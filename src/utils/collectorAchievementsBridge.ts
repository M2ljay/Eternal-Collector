/**
 * The Collector's achievements bridge — `window.__eternalCollectorAchievements`.
 *
 * Lets another plugin (Core's Home Achievements tab) read The Collector's
 * RetroAchievements data: the newest unlocks and the started games closest to
 * 100%, each naming the ROM and its Steam shortcut appId. It also lets one (Core's
 * in-game menu) open a ROM's achievements on its game page. Read-only: it wraps
 * three backend reads and, for the second, the achievement-snapshot refresh the
 * console page already makes; the opener changes nothing but the page shown. No
 * wrapper throws, every failure is `{ ok: false, reason }`
 * with a fixed reason code and no message, so nothing from an error (and never the
 * RetroAchievements Web API key, which no answer carries) can leave through it.
 * Contract: `docs/architecture/achievement-journal.md#achievements-bridge`.
 */

import { Navigation } from "@decky/ui";
import {
  getCachedGameDetail,
  getClosestRaCompletions,
  getLiveRaUnlocks,
  getRecentRaUnlocks,
  refreshConsoleAchievements,
} from "../api/backend";
import { requestRomTab } from "./romTabRequest";
import type {
  ClosestRaCompletionsAnswer,
  LiveRaUnlockWire,
  RaCompletionWire,
  RecentRaUnlockWire,
} from "../types/achievements";

export const COLLECTOR_ACHIEVEMENTS_GLOBAL = "__eternalCollectorAchievements";
/** Dispatched on `window` each time the bridge is installed. */
export const COLLECTOR_ACHIEVEMENTS_READY_EVENT = "eternal_collector_achievements_ready";
/** 2 added `openRomAchievements`; 3 added `getLiveUnlocks`. */
export const COLLECTOR_ACHIEVEMENTS_VERSION = 3;

export const MIN_LIMIT = 1;
export const MAX_LIMIT = 50;
/** The snapshot is re-read from RomM when it is older than this, as the console page does. */
export const SNAPSHOT_MAX_AGE_MS = 3_600_000;

export interface RecentUnlock {
  romId: number;
  /** The Steam shortcut appId; null when the game's ROM has no shortcut. */
  appId: number | null;
  game: string;
  platform: string;
  title: string;
  description: string;
  /** A public https URL on media.retroachievements.org, or null. */
  badgeUrl: string | null;
  /** ISO-8601, UTC. */
  unlockedAt: string;
  hardcore: boolean;
}

export interface LiveUnlock extends RecentUnlock {
  achievementId: number;
  points: number;
  /** RetroAchievements' own unlock percentage (0-100) in the unlock's mode, or null. */
  rarity: number | null;
  /** The newest unlock of a game whose set it finished. */
  mastered: boolean;
}

export interface CompletionProgress {
  romId: number;
  appId: number | null;
  game: string;
  platform: string;
  earned: number;
  total: number;
  /** 0-100, one decimal; never 0 or 100 in an answer. */
  percent: number;
}

export type BridgeFailure = { ok: false; reason: string };
export type RecentUnlocksAnswer = { ok: true; items: RecentUnlock[] } | BridgeFailure;
export type ClosestToCompleteAnswer = { ok: true; items: CompletionProgress[] } | BridgeFailure;
export type OpenRomAchievementsAnswer = { ok: true } | BridgeFailure;
export type LiveUnlocksAnswer = { ok: true; showInCore: boolean; items: LiveUnlock[] } | BridgeFailure;

/** The tab request `openRomAchievements` makes: the pane name, so it follows the pane if it moves tab. */
export const ACHIEVEMENTS_PANE = "achievements";

export interface CollectorAchievementsBridge {
  readonly version: number;
  /** The newest unlocks in games of the library, newest first. Needs the RetroAchievements Web API key. */
  getRecentUnlocks(limit: number): Promise<RecentUnlocksAnswer>;
  /** Started, unfinished games, highest completion first (0% and 100% left out). From RomM's progress data. */
  getClosestToComplete(limit: number): Promise<ClosestToCompleteAnswer>;
  /**
   * Open the game page of the ROM whose Steam shortcut is *appId*, on the tab
   * that holds its achievements. `not_found` when the appId is not one of The
   * Collector's ROM shortcuts; nothing is opened then.
   */
  openRomAchievements(appId: number): Promise<OpenRomAchievementsAnswer>;
  /**
   * The last minutes' unlocks in games of the library, newest first, with their
   * ids, points, rarity and Mastery flag, and whether the user wants them shown
   * in Core. Needs the RetroAchievements Web API key.
   */
  getLiveUnlocks(): Promise<LiveUnlocksAnswer>;
}

export interface CollectorAchievementsBridgeDeps {
  /** Milliseconds since the epoch; injectable for tests. */
  readonly now?: () => number;
}

const MEDIA_HOST = "media.retroachievements.org";
const REASON = /^[a-z_]{1,40}$/;

function fail(reason: string): BridgeFailure {
  return { ok: false, reason };
}

/** A limit clamped to 1-50, or null when *value* is not a finite number. */
export function clampLimit(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, Math.floor(value)));
}

/**
 * *url* when it is a plain https image URL on RetroAchievements' media host (no
 * user info, port, query or fragment), else null. The backend checks the same
 * (`domain/ra_web.public_badge_url`); checking again here keeps the bridge's
 * promise independent of it.
 */
export function publicBadgeUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url || url.includes("?") || url.includes("#")) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== MEDIA_HOST) return null;
  if (parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) return null;
  return url;
}

/** A backend failure reason as a bridge reason: the bridge's own names, else the code if it is a plain one. */
function bridgeReason(reason: unknown): string {
  if (reason === "no_web_api_key" || reason === "no_snapshot") return "not_configured";
  if (reason === "invalid_argument") return "bad_request";
  return typeof reason === "string" && REASON.test(reason) ? reason : "backend_error";
}

/** A Steam appId: a positive integer that fits Steam's unsigned 32 bits. */
function appIdOf(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 0xffff_ffff ? value : null;
}

function toUnlock(w: RecentRaUnlockWire): RecentUnlock {
  return {
    romId: w.rom_id,
    appId: appIdOf(w.app_id),
    game: w.game,
    platform: w.platform,
    title: w.title,
    description: w.description,
    badgeUrl: publicBadgeUrl(w.badge_url),
    unlockedAt: w.unlocked_at,
    hardcore: w.hardcore === true,
  };
}

function percentOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

function toLiveUnlock(w: LiveRaUnlockWire): LiveUnlock {
  const points = typeof w.points === "number" && Number.isInteger(w.points) && w.points >= 0 ? w.points : 0;
  return {
    ...toUnlock(w),
    achievementId: w.achievement_id,
    points,
    rarity: percentOf(w.rarity),
    mastered: w.mastered === true,
  };
}

function toProgress(w: RaCompletionWire): CompletionProgress {
  return {
    romId: w.rom_id,
    appId: appIdOf(w.app_id),
    game: w.game,
    platform: w.platform,
    earned: w.earned,
    total: w.total,
    percent: w.percent,
  };
}

async function guarded<T>(run: () => Promise<T | BridgeFailure>): Promise<T | BridgeFailure> {
  try {
    return await run();
  } catch {
    return fail("bridge_error");
  }
}

export function createCollectorAchievementsBridge(
  deps: CollectorAchievementsBridgeDeps = {},
): CollectorAchievementsBridge {
  const now = deps.now ?? Date.now;
  let lastRefreshAttempt: number | null = null;
  let refreshing: Promise<void> | null = null;

  const isStale = (answer: ClosestRaCompletionsAnswer): boolean => {
    if (!answer.success) return answer.reason === "no_snapshot";
    const at = Date.parse(answer.fetched_at);
    return Number.isNaN(at) || now() - at > SNAPSHOT_MAX_AGE_MS;
  };

  /** One RomM re-read at a time, and at most one attempt an hour whatever its outcome. */
  const refreshSnapshot = (): Promise<void> => {
    if (refreshing) return refreshing;
    if (lastRefreshAttempt !== null && now() - lastRefreshAttempt < SNAPSHOT_MAX_AGE_MS) return Promise.resolve();
    lastRefreshAttempt = now();
    refreshing = refreshConsoleAchievements()
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        refreshing = null;
      });
    return refreshing;
  };

  const bridge: CollectorAchievementsBridge = {
    version: COLLECTOR_ACHIEVEMENTS_VERSION,

    getRecentUnlocks: (limit) =>
      guarded(async (): Promise<RecentUnlocksAnswer> => {
        const size = clampLimit(limit);
        if (size === null) return fail("bad_request");
        const answer = await getRecentRaUnlocks(size);
        if (!answer.success) return fail(bridgeReason(answer.reason));
        return { ok: true, items: answer.items.slice(0, size).map(toUnlock) };
      }),

    getLiveUnlocks: () =>
      guarded(async (): Promise<LiveUnlocksAnswer> => {
        const answer = await getLiveRaUnlocks();
        if (!answer.success) return fail(bridgeReason(answer.reason));
        return {
          ok: true,
          showInCore: answer.show_in_core !== false,
          items: answer.items.slice(0, MAX_LIMIT).map(toLiveUnlock),
        };
      }),

    getClosestToComplete: (limit) =>
      guarded(async (): Promise<ClosestToCompleteAnswer> => {
        const size = clampLimit(limit);
        if (size === null) return fail("bad_request");
        let answer = await getClosestRaCompletions(size);
        if (isStale(answer)) {
          await refreshSnapshot();
          answer = await getClosestRaCompletions(size);
        }
        if (!answer.success) return fail(bridgeReason(answer.reason));
        return { ok: true, items: answer.items.slice(0, size).map(toProgress) };
      }),

    openRomAchievements: (appId) =>
      guarded(async (): Promise<OpenRomAchievementsAnswer> => {
        const id = appIdOf(appId);
        if (id === null) return fail("bad_request");
        const detail = await getCachedGameDetail(id);
        if (!detail.found) return fail("not_found");
        requestRomTab(id, ACHIEVEMENTS_PANE, now());
        Navigation.Navigate(`/library/app/${id}`);
        return { ok: true };
      }),
  };
  return Object.freeze(bridge);
}

/**
 * Publish the bridge on `window` and announce it. Returns the uninstall
 * function, which withdraws the global only if it is still this one.
 */
export function installCollectorAchievementsBridge(deps: CollectorAchievementsBridgeDeps = {}): () => void {
  const bridge = createCollectorAchievementsBridge(deps);
  const target = globalThis as unknown as Record<string, unknown>;
  target[COLLECTOR_ACHIEVEMENTS_GLOBAL] = bridge;
  globalThis.dispatchEvent(
    new CustomEvent(COLLECTOR_ACHIEVEMENTS_READY_EVENT, { detail: { version: COLLECTOR_ACHIEVEMENTS_VERSION } }),
  );
  return () => {
    if (target[COLLECTOR_ACHIEVEMENTS_GLOBAL] === bridge) delete target[COLLECTOR_ACHIEVEMENTS_GLOBAL];
  };
}
