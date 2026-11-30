/**
 * Automatic library sync: a normal sync started by the plugin instead of the
 * Sync Library button, when the setting is on (`auto_sync`, default on).
 *
 * - At plugin load, after a short settle, when the last completed sync is a day
 *   old or older (or there has never been one).
 * - Then checked every hour, so it runs once a day; a check while a game runs,
 *   while a sync or a preview is open, or while RomM is offline does nothing,
 *   and the next check tries again.
 *
 * The run is the button's run through the same callables, so the backend's run
 * lifecycle (`LibrarySyncStateBox`) admits or refuses it exactly as it does a
 * press, and every removal keeps its proofs. It follows Skip Preview (the
 * persisted `skip_preview` setting): with Skip Preview on it is `start_sync`;
 * otherwise it asks for a preview and applies it only when the preview removes
 * no game. A preview that would remove games is left pending in the main page's
 * preview card (`pendingPreviewStore`) for the user to answer, and a
 * notification says so; no further automatic run starts while it is open. A
 * preview with nothing to apply is discarded.
 */

import {
  getSettings,
  getSyncStats,
  startSync,
  syncApplyDelta,
  syncCancelPreview,
  syncPreview,
  logError,
} from "../api/backend";
import { getRommConnectionState } from "./connectionState";
import { detach } from "./detach";
import { adoptPreview, clearPendingPreview, getPendingPreviewSnapshot } from "./pendingPreviewStore";
import { previewHasChanges, previewRemovals } from "./previewWork";
import { isAnyAppRunning } from "./runningApps";
import { reconcileStaleShortcuts, resetSyncCancel } from "./syncManager";
import { getSyncProgress, setSyncProgress } from "./syncProgress";
import { showToast } from "./toast";

/** A sync is due when the last completed one is this old. */
export const AUTO_SYNC_AGE_MS = 24 * 60 * 60 * 1000;
/** How often the plugin checks whether a sync is due. */
export const AUTO_SYNC_CHECK_MS = 60 * 60 * 1000;
/** The wait after plugin load before the first check, so Steam and the connection probe settle. */
export const AUTO_SYNC_START_DELAY_MS = 90 * 1000;
/** After an automatic run was started (or refused), the next one waits at least this long. */
export const AUTO_SYNC_RETRY_MS = 6 * 60 * 60 * 1000;

export type AutoSyncOutcome =
  | "off"
  | "not_due"
  | "busy"
  | "game_running"
  | "offline"
  | "started"
  | "applied"
  | "held_for_review"
  | "nothing_to_apply"
  | "failed";

let lastAttemptMs = 0;

/** Whether a sync is due: never synced, or the last completed sync is at least a day old. */
export function syncIsDue(lastSync: string | null | undefined, nowMs: number): boolean {
  if (!lastSync) return true;
  const at = Date.parse(lastSync);
  return Number.isNaN(at) || nowMs - at >= AUTO_SYNC_AGE_MS;
}

/** One check: start an automatic sync when it is on, due, and nothing stands in its way. */
export async function runAutoSyncCheck(nowMs: number = Date.now()): Promise<AutoSyncOutcome> {
  const settings = await getSettings();
  if (settings.auto_sync === false) return "off";
  if (nowMs - lastAttemptMs < AUTO_SYNC_RETRY_MS) return "not_due";
  if (getSyncProgress().running || getPendingPreviewSnapshot()) return "busy";
  if (isAnyAppRunning()) return "game_running";
  if (getRommConnectionState() === "offline") return "offline";
  const stats = await getSyncStats();
  if (!syncIsDue(stats.last_sync, nowMs)) return "not_due";

  lastAttemptMs = nowMs;
  resetSyncCancel();
  setSyncProgress({ running: true, stage: "fetching", message: "Fetching library..." });
  const stop = () => setSyncProgress({ running: false, stage: "" });
  await reconcileStaleShortcuts();

  if (settings.skip_preview === true) {
    const started = await startSync();
    if (!started.success) {
      stop();
      return "failed";
    }
    return "started";
  }

  const preview = await syncPreview();
  if (!preview.success) {
    stop();
    return "failed";
  }
  if (previewRemovals(preview) > 0) {
    adoptPreview(preview);
    stop();
    const games = previewRemovals(preview) === 1 ? "1 game" : `${previewRemovals(preview)} games`;
    showToast(`Library sync would remove ${games}. Open The Collector to review it.`);
    return "held_for_review";
  }
  if (!previewHasChanges(preview)) {
    stop();
    await syncCancelPreview();
    return "nothing_to_apply";
  }
  // Applying answers the preview: nothing of it stays staged on either side.
  clearPendingPreview();
  setSyncProgress({ running: true, stage: "applying", message: "Applying changes..." });
  const applied = await syncApplyDelta(preview.preview_id);
  if (!applied.success) {
    stop();
    return "failed";
  }
  return "applied";
}

function check(): void {
  detach(
    runAutoSyncCheck().catch((e: unknown) => {
      setSyncProgress({ running: false, stage: "" });
      logError(`Automatic library sync failed: ${e}`);
    }),
  );
}

/** Start the checks (the first after `AUTO_SYNC_START_DELAY_MS`); returns the stop function for onDismount. */
export function startAutoSync(): () => void {
  const first = setTimeout(check, AUTO_SYNC_START_DELAY_MS);
  const timer = setInterval(check, AUTO_SYNC_CHECK_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}

export function resetAutoSyncForTests(): void {
  lastAttemptMs = 0;
}
