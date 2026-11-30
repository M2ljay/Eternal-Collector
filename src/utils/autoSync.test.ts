import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toaster } from "@decky/api";
import * as backend from "../api/backend";
import { AUTO_SYNC_AGE_MS, resetAutoSyncForTests, runAutoSyncCheck, syncIsDue } from "./autoSync";
import { getPendingPreviewSnapshot, resetPendingPreviewStoreForTests } from "./pendingPreviewStore";
import { getSyncProgress, setSyncProgress } from "./syncProgress";
import { setRommConnectionState } from "./connectionState";
import type { SyncPreview } from "../types";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const OLD = new Date(NOW - AUTO_SYNC_AGE_MS - 1000).toISOString();
const RECENT = new Date(NOW - 60_000).toISOString();

const preview = (over: Partial<SyncPreview["summary"]> = {}): SyncPreview => ({
  success: true,
  preview_id: "p1",
  new_names: [],
  changed_names: [],
  summary: {
    new_count: 2,
    changed_count: 0,
    unchanged_count: 10,
    remove_count: 0,
    disabled_platform_remove_count: 0,
    ...over,
  },
});

function settings(over: Record<string, unknown> = {}) {
  vi.mocked(backend.getSettings).mockResolvedValue({ auto_sync: true, skip_preview: false, ...over } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetAutoSyncForTests();
  resetPendingPreviewStoreForTests();
  setSyncProgress({ running: false, stage: "" });
  setRommConnectionState("connected");
  settings();
  vi.mocked(backend.getSyncStats).mockResolvedValue({ last_sync: OLD } as never);
  vi.mocked(backend.syncPreview).mockResolvedValue(preview());
  vi.mocked(backend.syncApplyDelta).mockResolvedValue({ success: true } as never);
  vi.mocked(backend.startSync).mockResolvedValue({ success: true } as never);
  vi.mocked(backend.syncCancelPreview).mockResolvedValue({ success: true } as never);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("syncIsDue", () => {
  it("is due with no sync yet or a day-old one, not after a recent one", () => {
    expect(syncIsDue(null, NOW)).toBe(true);
    expect(syncIsDue(OLD, NOW)).toBe(true);
    expect(syncIsDue(RECENT, NOW)).toBe(false);
  });
});

describe("runAutoSyncCheck", () => {
  it("does nothing when the setting is off", async () => {
    settings({ auto_sync: false });
    expect(await runAutoSyncCheck(NOW)).toBe("off");
    expect(backend.syncPreview).not.toHaveBeenCalled();
  });

  it("does nothing when the last sync is recent", async () => {
    vi.mocked(backend.getSyncStats).mockResolvedValue({ last_sync: RECENT } as never);
    expect(await runAutoSyncCheck(NOW)).toBe("not_due");
    expect(backend.syncPreview).not.toHaveBeenCalled();
  });

  it("defers while a game runs, a sync runs, or RomM is offline", async () => {
    vi.stubGlobal("SteamUIStore", { RunningApps: [{ appid: 5, display_name: "Game" }] });
    expect(await runAutoSyncCheck(NOW)).toBe("game_running");
    vi.unstubAllGlobals();
    setSyncProgress({ running: true, stage: "applying" });
    expect(await runAutoSyncCheck(NOW)).toBe("busy");
    setSyncProgress({ running: false, stage: "" });
    setRommConnectionState("offline");
    expect(await runAutoSyncCheck(NOW)).toBe("offline");
    expect(backend.syncPreview).not.toHaveBeenCalled();
    expect(backend.startSync).not.toHaveBeenCalled();
  });

  it("with Skip Preview on, runs the per-unit sync", async () => {
    settings({ skip_preview: true });
    expect(await runAutoSyncCheck(NOW)).toBe("started");
    expect(backend.startSync).toHaveBeenCalledTimes(1);
    expect(backend.syncPreview).not.toHaveBeenCalled();
  });

  it("with previews on, applies a preview that removes nothing", async () => {
    expect(await runAutoSyncCheck(NOW)).toBe("applied");
    expect(backend.syncApplyDelta).toHaveBeenCalledWith("p1");
    expect(getPendingPreviewSnapshot()).toBeNull();
  });

  it("with previews on, holds a preview that removes games for the user and says so", async () => {
    vi.mocked(backend.syncPreview).mockResolvedValue(preview({ remove_count: 3 }));
    expect(await runAutoSyncCheck(NOW)).toBe("held_for_review");
    expect(backend.syncApplyDelta).not.toHaveBeenCalled();
    expect(getPendingPreviewSnapshot()?.preview_id).toBe("p1");
    expect(getSyncProgress().running).toBe(false);
    expect(toaster.toast).toHaveBeenCalledWith(
      expect.objectContaining({ body: "Library sync would remove 3 games. Open The Collector to review it." }),
    );
    // No further automatic run while that preview waits for an answer.
    resetAutoSyncForTests();
    expect(await runAutoSyncCheck(NOW)).toBe("busy");
  });

  it("discards a preview with nothing to apply", async () => {
    vi.mocked(backend.syncPreview).mockResolvedValue(preview({ new_count: 0 }));
    expect(await runAutoSyncCheck(NOW)).toBe("nothing_to_apply");
    expect(backend.syncCancelPreview).toHaveBeenCalledTimes(1);
    expect(backend.syncApplyDelta).not.toHaveBeenCalled();
  });

  it("tries at most once per six hours, and clears its running flag when the backend refuses", async () => {
    vi.mocked(backend.syncPreview).mockResolvedValue({ success: false, message: "sync_in_progress" } as never);
    expect(await runAutoSyncCheck(NOW)).toBe("failed");
    expect(getSyncProgress().running).toBe(false);
    expect(await runAutoSyncCheck(NOW + 60_000)).toBe("not_due");
    expect(backend.syncPreview).toHaveBeenCalledTimes(1);
  });
});
