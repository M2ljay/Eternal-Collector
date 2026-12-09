import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as backend from "../api/backend";
import { getDownloadState, setDownloads, updateDownload } from "./downloadStore";
import {
  COLLECTOR_DOWNLOADS_GLOBAL,
  COLLECTOR_DOWNLOADS_READY_EVENT,
  PUBLIC_COVER_HOSTS,
  SUBSCRIBE_INTERVAL_MS,
  createCollectorDownloadsBridge,
  installCollectorDownloadsBridge,
  publicCoverUrl,
  stateOf,
  type BridgeDownloadItem,
} from "./collectorDownloadsBridge";
import type { DownloadItem } from "../types";

const IGDB = "https://images.igdb.com/igdb/image/upload/t_cover_big/co3nnx.jpg";
const START = Date.parse("2026-12-09T05:00:00Z");

function entry(overrides: Partial<DownloadItem> = {}): DownloadItem {
  return {
    rom_id: 7,
    rom_name: "Ocarina of Time",
    platform_name: "Nintendo 64",
    file_name: "zelda.z64",
    status: "downloading",
    progress: 0.1,
    bytes_downloaded: 1_000,
    total_bytes: 10_000,
    resumable: true,
    ...overrides,
  };
}

const queue = () => vi.mocked(backend.getDownloadQueue);
const card = () => vi.mocked(backend.getRomPublicCard);
const pause = () => vi.mocked(backend.pauseDownload);
const resume = () => vi.mocked(backend.resumeDownload);
const cancel = () => vi.mocked(backend.cancelDownload);
const clear = () => vi.mocked(backend.clearCompletedDownloads);

let clock = START;
const now = () => clock;

/** Let the card requests settle. */
async function settle() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

beforeEach(() => {
  clock = START;
  setDownloads([]);
  for (const mock of [queue(), card(), pause(), resume(), cancel(), clear()]) mock.mockReset();
  card().mockResolvedValue({ success: true, platform: "Nintendo 64", app_id: 3_000_000_123, cover_url: IGDB });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("publicCoverUrl (the now-playing rule)", () => {
  it.each([
    [IGDB, IGDB],
    ["http://images.igdb.com/igdb/image/upload/t_cover_big/co3nnx.jpg", null],
    ["https://images.igdb.com/", null],
    ["https://images.igdb.com/a.jpg?x=1", null],
    ["https://images.igdb.com/a.jpg#x", null],
    ["https://user:pw@images.igdb.com/a.jpg", null],
    ["https://images.igdb.com:8443/a.jpg", null],
    ["https://romm.example.lan/assets/romm/resources/roms/7/cover/big.png", null],
    ["https://neoclone.screenscraper.fr/api2/mediaJeu.php", null],
    ["", null],
    [null, null],
    [42, null],
  ])("%s -> %s", (url, expected) => {
    expect(publicCoverUrl(url)).toBe(expected);
  });

  it("allows exactly the backend's hosts", () => {
    const backendSource = readFileSync(resolve(__dirname, "../../py_modules/domain/now_playing.py"), "utf8");
    const block = /PUBLIC_COVER_HOSTS = frozenset\(\s*\{([^}]*)\}/.exec(backendSource)?.[1] ?? "";
    const hosts = [...block.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(hosts)).toEqual(new Set(PUBLIC_COVER_HOSTS));
  });
});

describe("stateOf", () => {
  it.each([
    ["downloading", "active"],
    ["extracting", "active"],
    ["queued", "queued"],
    ["paused", "paused"],
    ["completed", "done"],
    ["failed", "failed"],
    ["cancelled", null],
  ] as const)("%s -> %s", (status, state) => {
    expect(stateOf(status)).toBe(state);
  });
});

describe("list", () => {
  it("maps the backend queue to the bridge's items, the card filled in once it is read", async () => {
    queue().mockResolvedValue({ downloads: [entry(), entry({ rom_id: 8, status: "cancelled" })] });
    const bridge = createCollectorDownloadsBridge({ now });
    const first = await bridge.list();
    expect(first).toEqual({
      ok: true,
      items: [
        {
          romId: 7,
          appId: null,
          name: "Ocarina of Time",
          console: "Nintendo 64",
          state: "active",
          bytes: 1_000,
          total: 10_000,
          speedBps: null,
          coverUrl: null,
          finishedAt: null,
        },
      ],
    });
    await settle();
    const second = await bridge.list();
    expect(second.ok && second.items[0]).toMatchObject({ appId: 3_000_000_123, coverUrl: IGDB });
    expect(card()).toHaveBeenCalledTimes(1);
    expect(card()).toHaveBeenCalledWith(7);
  });

  it("never carries a cover the rule refuses, and shows the plugin's platform name", async () => {
    card().mockResolvedValue({
      success: true,
      platform: "PlayStation 1",
      app_id: 3_000_000_123,
      cover_url: "https://romm.example.lan/assets/romm/resources/roms/7/cover/big.png",
    });
    queue().mockResolvedValue({ downloads: [entry({ platform_name: "PlayStation" })] });
    const bridge = createCollectorDownloadsBridge({ now });
    await bridge.list();
    await settle();
    const answer = await bridge.list();
    expect(answer.ok && answer.items[0]).toMatchObject({ console: "PlayStation 1", coverUrl: null });
    expect(JSON.stringify(answer)).not.toContain("romm");
  });

  it("an appId outside Steam's range is null", async () => {
    card().mockResolvedValue({ success: true, platform: "N64", app_id: 2 ** 33, cover_url: null });
    queue().mockResolvedValue({ downloads: [entry()] });
    const bridge = createCollectorDownloadsBridge({ now });
    await bridge.list();
    await settle();
    const answer = await bridge.list();
    expect(answer.ok && answer.items[0]!.appId).toBeNull();
  });

  it("a failed or rejected queue read is a fixed reason, never its text", async () => {
    const bridge = createCollectorDownloadsBridge({ now });
    queue().mockRejectedValue(new Error("http://romm.lan/api token=secret"));
    expect(await bridge.list()).toEqual({ ok: false, reason: "bridge_error" });
    queue().mockResolvedValue({ downloads: null } as never);
    expect(await bridge.list()).toEqual({ ok: false, reason: "backend_error" });
    queue().mockResolvedValue(undefined as never);
    expect(await bridge.list()).toEqual({ ok: false, reason: "bridge_error" });
  });

  it("a card that fails is asked again on a later read, never throws", async () => {
    card().mockRejectedValueOnce(new Error("boom"));
    queue().mockResolvedValue({ downloads: [entry()] });
    const bridge = createCollectorDownloadsBridge({ now });
    await bridge.list();
    await settle();
    await bridge.list();
    await settle();
    expect(card()).toHaveBeenCalledTimes(2);
  });

  it("measures the speed from the progress frames and stamps the finish", async () => {
    const bridge = createCollectorDownloadsBridge({ now });
    queue().mockResolvedValue({ downloads: [entry({ bytes_downloaded: 1_000 })] });
    await bridge.list();
    clock += 1_000;
    queue().mockResolvedValue({ downloads: [entry({ bytes_downloaded: 3_000 })] });
    const moving = await bridge.list();
    expect(moving.ok && moving.items[0]!.speedBps).toBe(2_000);
    clock += 1_000;
    queue().mockResolvedValue({ downloads: [entry({ status: "completed", bytes_downloaded: 10_000 })] });
    const done = await bridge.list();
    expect(done.ok && done.items[0]).toMatchObject({
      state: "done",
      speedBps: null,
      finishedAt: new Date(clock).toISOString(),
    });
    clock += 5_000;
    const later = await bridge.list();
    expect(later.ok && later.items[0]!.finishedAt).toBe(new Date(START + 2_000).toISOString());
  });
});

describe("actions", () => {
  it.each([
    ["pause", pause],
    ["resume", resume],
    ["cancel", cancel],
  ] as const)("%s calls its callable and answers ok", async (name, mock) => {
    mock().mockResolvedValue({ success: true, message: "done" } as never);
    const bridge = createCollectorDownloadsBridge({ now });
    expect(await bridge[name](7)).toEqual({ ok: true });
    expect(mock()).toHaveBeenCalledWith(7);
  });

  it.each([0, -1, 1.5, Number.NaN, "7", null, undefined, 2 ** 60])(
    "refuses rom id %s before the backend",
    async (bad) => {
      const bridge = createCollectorDownloadsBridge({ now });
      for (const name of ["pause", "resume", "cancel"] as const) {
        expect(await bridge[name](bad as never)).toEqual({ ok: false, reason: "bad_request" });
      }
      expect(pause()).not.toHaveBeenCalled();
      expect(resume()).not.toHaveBeenCalled();
      expect(cancel()).not.toHaveBeenCalled();
    },
  );

  it("a refusal keeps a plain code and drops the message", async () => {
    resume().mockResolvedValue({
      success: false,
      reason: "target_occupied",
      message: "C:\\Games\\roms\\zelda.z64",
    } as never);
    pause().mockResolvedValue({ success: false, message: "no reason" } as never);
    cancel().mockResolvedValue({ success: false, reason: "Some Text With Spaces", message: "x" } as never);
    const bridge = createCollectorDownloadsBridge({ now });
    expect(await bridge.resume(7)).toEqual({ ok: false, reason: "target_occupied" });
    expect(await bridge.pause(7)).toEqual({ ok: false, reason: "backend_error" });
    expect(await bridge.cancel(7)).toEqual({ ok: false, reason: "backend_error" });
  });

  it("a rejected action is bridge_error", async () => {
    cancel().mockRejectedValue(new Error("secret text"));
    const bridge = createCollectorDownloadsBridge({ now });
    expect(await bridge.cancel(7)).toEqual({ ok: false, reason: "bridge_error" });
  });

  it("clearCompleted clears the backend and the store's finished entries", async () => {
    setDownloads([entry(), entry({ rom_id: 8, status: "completed" }), entry({ rom_id: 9, status: "failed" })]);
    clear().mockResolvedValue({ success: true, cleared: 2 });
    const bridge = createCollectorDownloadsBridge({ now });
    expect(await bridge.clearCompleted()).toEqual({ ok: true });
    expect(getDownloadState().map((d) => d.rom_id)).toEqual([7]);
    clear().mockResolvedValue({ success: false, cleared: 0 });
    expect(await bridge.clearCompleted()).toEqual({ ok: false, reason: "backend_error" });
    clear().mockRejectedValue(new Error("x"));
    expect(await bridge.clearCompleted()).toEqual({ ok: false, reason: "bridge_error" });
  });
});

describe("subscribe", () => {
  it("hears progress, completion and queue changes, at most 4 times a second", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    const bridge = createCollectorDownloadsBridge();
    const heard: BridgeDownloadItem[][] = [];
    const stop = bridge.subscribe((items) => heard.push(items));
    vi.advanceTimersByTime(0);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toEqual([]);

    for (let i = 1; i <= 20; i++) {
      updateDownload(entry({ bytes_downloaded: i * 100 }));
      vi.advanceTimersByTime(50);
    }
    // 1 second of frames every 50 ms: at most 4 more deliveries, the newest bytes in the last.
    expect(heard.length).toBeLessThanOrEqual(1 + 4 + 1);
    vi.advanceTimersByTime(SUBSCRIBE_INTERVAL_MS);
    expect(heard[heard.length - 1]?.[0]).toMatchObject({ romId: 7, bytes: 2_000, state: "active" });

    updateDownload(entry({ status: "completed", bytes_downloaded: 10_000 }));
    vi.advanceTimersByTime(SUBSCRIBE_INTERVAL_MS);
    expect(heard[heard.length - 1]?.[0]).toMatchObject({ state: "done" });
    expect(heard[heard.length - 1]?.[0]!.finishedAt).not.toBeNull();

    setDownloads([]);
    vi.advanceTimersByTime(SUBSCRIBE_INTERVAL_MS);
    expect(heard[heard.length - 1]).toEqual([]);

    const count = heard.length;
    stop();
    updateDownload(entry());
    vi.advanceTimersByTime(SUBSCRIBE_INTERVAL_MS * 4);
    expect(heard).toHaveLength(count);
  });

  it("a throwing subscriber is ignored and the others still hear", () => {
    vi.useFakeTimers();
    const bridge = createCollectorDownloadsBridge();
    const heard: number[] = [];
    bridge.subscribe(() => {
      throw new Error("subscriber");
    });
    bridge.subscribe((items) => heard.push(items.length));
    updateDownload(entry());
    expect(() => vi.advanceTimersByTime(SUBSCRIBE_INTERVAL_MS)).not.toThrow();
    expect(heard[heard.length - 1]).toBe(1);
  });

  it("refuses a non-function without throwing; unsubscribing twice is safe", () => {
    const bridge = createCollectorDownloadsBridge();
    const stop = bridge.subscribe("nope" as never);
    expect(() => stop()).not.toThrow();
    const real = bridge.subscribe(() => undefined);
    real();
    expect(() => real()).not.toThrow();
  });

  it("subscribers get copies: a change to one never reaches the bridge", () => {
    vi.useFakeTimers();
    const bridge = createCollectorDownloadsBridge();
    let first: BridgeDownloadItem[] = [];
    let second: BridgeDownloadItem[] = [];
    bridge.subscribe((items) => {
      first = items;
      if (items[0]) items[0].name = "changed";
    });
    bridge.subscribe((items) => (second = items));
    updateDownload(entry());
    vi.advanceTimersByTime(SUBSCRIBE_INTERVAL_MS);
    expect(first[0]!.name).toBe("changed");
    expect(second[0]!.name).toBe("Ocarina of Time");
  });
});

describe("install", () => {
  it("publishes the frozen bridge, announces it, and withdraws only its own global", () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const ready = vi.fn();
    globalThis.addEventListener(COLLECTOR_DOWNLOADS_READY_EVENT, ready);
    const uninstall = installCollectorDownloadsBridge();
    const published = g[COLLECTOR_DOWNLOADS_GLOBAL] as { version: number };
    expect(published.version).toBe(1);
    expect(Object.isFrozen(published)).toBe(true);
    expect(ready).toHaveBeenCalledTimes(1);
    expect((ready.mock.calls[0]![0] as CustomEvent).detail).toEqual({ version: 1 });
    const other = { version: 99 };
    g[COLLECTOR_DOWNLOADS_GLOBAL] = other;
    uninstall();
    expect(g[COLLECTOR_DOWNLOADS_GLOBAL]).toBe(other);
    delete g[COLLECTOR_DOWNLOADS_GLOBAL];
    globalThis.removeEventListener(COLLECTOR_DOWNLOADS_READY_EVENT, ready);
  });

  it("has exactly the agreed shape", () => {
    const bridge = createCollectorDownloadsBridge();
    expect(Object.keys(bridge).sort()).toEqual([
      "cancel",
      "clearCompleted",
      "list",
      "pause",
      "resume",
      "subscribe",
      "version",
    ]);
  });
});
