/**
 * The Collector's downloads bridge — `window.__eternalCollectorDownloads`.
 *
 * Lets another plugin (Core's Downloads page, which shows ROM downloads next to
 * Steam's) read The Collector's download queue and act on it: pause, resume,
 * cancel, clear the finished ones. Read and act only, under the achievements
 * bridge's safety rules: no wrapper throws, every failure is `{ ok: false, reason }`
 * with a fixed reason code and no message, nothing in an item points at the RomM
 * server (the cover is only a public metadata-provider URL, the now-playing rule,
 * else null), and a subscriber that throws is ignored.
 *
 * It maps the existing pieces: `get_download_queue`, `pause_download`,
 * `resume_download`, `cancel_download`, `clear_completed_downloads`, and the
 * download store the `download_progress` / `download_complete` /
 * `download_failed` listeners already feed (index.tsx). The per-ROM card
 * (`get_rom_public_card`: shown platform name, Steam appId, public cover) is
 * asked once per ROM and kept.
 * Contract: `docs/architecture/downloads-bridge.md`.
 */

import {
  cancelDownload,
  clearCompletedDownloads,
  getDownloadQueue,
  getRomPublicCard,
  pauseDownload,
  resumeDownload,
} from "../api/backend";
import { getDownloadState, onDownloadsChange, removeTerminalDownloads } from "./downloadStore";
import type { DownloadItem } from "../types";

export const COLLECTOR_DOWNLOADS_GLOBAL = "__eternalCollectorDownloads";
/** Dispatched on `window` each time the bridge is installed. */
export const COLLECTOR_DOWNLOADS_READY_EVENT = "eternal_collector_downloads_ready";
export const COLLECTOR_DOWNLOADS_VERSION = 1;
/** A subscriber hears at most this often (4 per second). */
export const SUBSCRIBE_INTERVAL_MS = 250;
/** The speed is a moving average over the progress frames, this much weight on the newest. */
export const SPEED_SMOOTHING = 0.3;

export type DownloadState = "active" | "queued" | "paused" | "done" | "failed";

export interface BridgeDownloadItem {
  romId: number;
  /** The Steam shortcut appId; null when the ROM has no shortcut (or before its card has been read). */
  appId: number | null;
  name: string;
  /** The platform name the plugin shows. */
  console: string;
  state: DownloadState;
  bytes: number;
  total: number;
  /** Bytes per second while active, from the progress frames; null otherwise or before two frames. */
  speedBps: number | null;
  /** A public https cover URL (the now-playing rule), else null. */
  coverUrl: string | null;
  /** ISO-8601 (UTC) when the bridge saw the download finish; null otherwise. */
  finishedAt: string | null;
}

export type BridgeFailure = { ok: false; reason: string };
export type DownloadListAnswer = { ok: true; items: BridgeDownloadItem[] } | BridgeFailure;
export type DownloadActionAnswer = { ok: true } | BridgeFailure;

export interface CollectorDownloadsBridge {
  readonly version: number;
  list(): Promise<DownloadListAnswer>;
  pause(romId: number): Promise<DownloadActionAnswer>;
  resume(romId: number): Promise<DownloadActionAnswer>;
  cancel(romId: number): Promise<DownloadActionAnswer>;
  clearCompleted(): Promise<DownloadActionAnswer>;
  /** Fires on progress, completion and queue changes, at most 4 times a second. Returns the unsubscribe. */
  subscribe(cb: (items: BridgeDownloadItem[]) => void): () => void;
}

export interface CollectorDownloadsBridgeDeps {
  /** Milliseconds since the epoch; injectable for tests. */
  readonly now?: () => number;
}

const REASON = /^[a-z_]{1,40}$/;

function fail(reason: string): BridgeFailure {
  return { ok: false, reason };
}

/** A ROM id: a positive safe integer. */
function romIdOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** A Steam appId: a positive integer that fits Steam's unsigned 32 bits. */
function appIdOf(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 0xffff_ffff ? value : null;
}

/**
 * The hosts a public cover may come from: the now-playing rule, the same list as the backend's
 * `domain/now_playing.PUBLIC_COVER_HOSTS` (a test pins the two equal). The backend already applies it; checking again
 * keeps the bridge's promise independent of it.
 */
export const PUBLIC_COVER_HOSTS: ReadonlySet<string> = new Set([
  "images.igdb.com",
  "cdn2.steamgriddb.com",
  "cdn.steamgriddb.com",
  "cdn.mobygames.com",
  "images.launchbox-app.com",
  "media.retroachievements.org",
]);

/** *url* when it is a plain https URL on a public cover host (no user info, port, query or fragment), else null. */
export function publicCoverUrl(url: unknown, hosts: ReadonlySet<string> = PUBLIC_COVER_HOSTS): string | null {
  if (typeof url !== "string" || !url || url.length > 512 || url.includes("?") || url.includes("#")) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !hosts.has(parsed.hostname.toLowerCase())) return null;
  if (parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) return null;
  if (parsed.pathname === "" || parsed.pathname === "/") return null;
  return url;
}

/** A queue status as the bridge's state; a cancelled entry is not listed. */
export function stateOf(status: DownloadItem["status"]): DownloadState | null {
  switch (status) {
    case "downloading":
    case "extracting":
      return "active";
    case "queued":
      return "queued";
    case "paused":
      return "paused";
    case "completed":
      return "done";
    case "failed":
      return "failed";
    default:
      return null;
  }
}

/** A backend failure reason as a bridge reason: a plain code passes, anything else is backend_error. */
function bridgeReason(reason: unknown): string {
  return typeof reason === "string" && REASON.test(reason) ? reason : "backend_error";
}

function nonNegative(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.slice(0, 300) : "";
}

type Card = { console: string | null; appId: number | null; coverUrl: string | null };
type Sample = { bytes: number; at: number; speed: number | null };

async function guarded<T>(run: () => Promise<T | BridgeFailure>): Promise<T | BridgeFailure> {
  try {
    return await run();
  } catch {
    return fail("bridge_error");
  }
}

export function createCollectorDownloadsBridge(deps: CollectorDownloadsBridgeDeps = {}): CollectorDownloadsBridge {
  const now = deps.now ?? Date.now;
  const cards = new Map<number, Card>();
  const asking = new Set<number>();
  const samples = new Map<number, Sample>();
  const finished = new Map<number, string>();
  const subscribers = new Set<(items: BridgeDownloadItem[]) => void>();

  /** Speed and finish time follow every queue change the bridge sees. */
  const observe = (queue: readonly DownloadItem[]) => {
    const at = now();
    for (const entry of queue) {
      const state = stateOf(entry.status);
      if (state === "done") {
        if (!finished.has(entry.rom_id)) finished.set(entry.rom_id, new Date(at).toISOString());
        samples.delete(entry.rom_id);
        continue;
      }
      finished.delete(entry.rom_id);
      if (state !== "active") {
        samples.delete(entry.rom_id);
        continue;
      }
      const bytes = nonNegative(entry.bytes_downloaded);
      const last = samples.get(entry.rom_id);
      if (!last || bytes < last.bytes) {
        samples.set(entry.rom_id, { bytes, at, speed: null });
        continue;
      }
      const elapsed = at - last.at;
      if (elapsed <= 0 || bytes === last.bytes) continue;
      const instant = ((bytes - last.bytes) * 1000) / elapsed;
      const speed = last.speed === null ? instant : last.speed + SPEED_SMOOTHING * (instant - last.speed);
      samples.set(entry.rom_id, { bytes, at, speed });
    }
  };

  /** Ask for a ROM's card once (a failed ask is tried again on a later read); a subscriber hears when it comes. */
  const askCard = (romId: number) => {
    if (cards.has(romId) || asking.has(romId)) return;
    asking.add(romId);
    void getRomPublicCard(romId)
      .then((answer) => {
        if (answer.success) {
          cards.set(romId, {
            console: text(answer.platform) || null,
            appId: appIdOf(answer.app_id),
            coverUrl: publicCoverUrl(answer.cover_url),
          });
          schedule();
        } else if (answer.reason === "not_found") {
          cards.set(romId, { console: null, appId: null, coverUrl: null });
        }
      })
      .catch(() => undefined)
      .finally(() => asking.delete(romId));
  };

  const toItem = (entry: DownloadItem): BridgeDownloadItem | null => {
    const romId = romIdOf(entry.rom_id);
    const state = stateOf(entry.status);
    if (romId === null || state === null) return null;
    const card = cards.get(romId);
    if (!card) askCard(romId);
    const sample = samples.get(romId);
    return {
      romId,
      appId: card?.appId ?? null,
      name: text(entry.rom_name),
      console: card?.console ?? text(entry.platform_name),
      state,
      bytes: nonNegative(entry.bytes_downloaded),
      total: nonNegative(entry.total_bytes),
      speedBps: state === "active" && sample?.speed != null ? Math.round(sample.speed) : null,
      coverUrl: card?.coverUrl ?? null,
      finishedAt: state === "done" ? (finished.get(romId) ?? null) : null,
    };
  };

  const itemsOf = (queue: readonly DownloadItem[]): BridgeDownloadItem[] =>
    queue.map(toItem).filter((item): item is BridgeDownloadItem => item !== null);

  // ---- subscribe: leading call, then at most one more per SUBSCRIBE_INTERVAL_MS with the latest queue ----
  let lastSent = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let unhook: (() => void) | null = null;

  const deliver = () => {
    timer = null;
    lastSent = now();
    const items = itemsOf(getDownloadState());
    for (const cb of [...subscribers]) {
      try {
        cb(items.map((item) => ({ ...item })));
      } catch {
        // A subscriber's failure is its own.
      }
    }
  };

  function schedule() {
    if (!subscribers.size || timer !== null) return;
    const wait = Math.max(0, lastSent + SUBSCRIBE_INTERVAL_MS - now());
    timer = setTimeout(deliver, wait);
  }

  const onChange = () => {
    try {
      observe(getDownloadState());
      schedule();
    } catch {
      // Never let a store notification fail.
    }
  };

  const act = (run: (romId: number) => Promise<{ success: boolean; reason?: string } | undefined>) => (romId: number) =>
    guarded(async (): Promise<DownloadActionAnswer> => {
      const id = romIdOf(romId);
      if (id === null) return fail("bad_request");
      const answer = await run(id);
      if (answer?.success) return { ok: true };
      return fail(bridgeReason(answer?.reason));
    });

  const bridge: CollectorDownloadsBridge = {
    version: COLLECTOR_DOWNLOADS_VERSION,

    list: () =>
      guarded(async (): Promise<DownloadListAnswer> => {
        const answer = await getDownloadQueue();
        if (!Array.isArray(answer.downloads)) return fail("backend_error");
        observe(answer.downloads);
        return { ok: true, items: itemsOf(answer.downloads) };
      }),

    pause: act((id) => pauseDownload(id)),
    resume: act((id) => resumeDownload(id)),
    cancel: act((id) => cancelDownload(id)),

    clearCompleted: () =>
      guarded(async (): Promise<DownloadActionAnswer> => {
        const answer = await clearCompletedDownloads();
        if (!answer.success) return fail("backend_error");
        removeTerminalDownloads();
        return { ok: true };
      }),

    subscribe: (cb) => {
      try {
        if (typeof cb !== "function") return () => undefined;
        subscribers.add(cb);
        if (!unhook) unhook = onDownloadsChange(onChange);
        observe(getDownloadState());
        schedule();
      } catch {
        return () => undefined;
      }
      return () => {
        try {
          subscribers.delete(cb);
          if (!subscribers.size) {
            unhook?.();
            unhook = null;
            if (timer !== null) clearTimeout(timer);
            timer = null;
          }
        } catch {
          // Unsubscribing never throws.
        }
      };
    },
  };
  return Object.freeze(bridge);
}

/**
 * Publish the bridge on `window` and announce it. Returns the uninstall
 * function, which withdraws the global only if it is still this one.
 */
export function installCollectorDownloadsBridge(deps: CollectorDownloadsBridgeDeps = {}): () => void {
  const bridge = createCollectorDownloadsBridge(deps);
  const target = globalThis as unknown as Record<string, unknown>;
  target[COLLECTOR_DOWNLOADS_GLOBAL] = bridge;
  globalThis.dispatchEvent(
    new CustomEvent(COLLECTOR_DOWNLOADS_READY_EVENT, { detail: { version: COLLECTOR_DOWNLOADS_VERSION } }),
  );
  return () => {
    if (target[COLLECTOR_DOWNLOADS_GLOBAL] === bridge) delete target[COLLECTOR_DOWNLOADS_GLOBAL];
  };
}
