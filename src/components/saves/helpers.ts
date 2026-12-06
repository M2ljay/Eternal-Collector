/**
 * Pure formatters and selectors for the SavesTab UI. Anything that takes
 * inputs and returns outputs without touching component state or React
 * belongs here; rendering helpers live alongside their components.
 */

import type { DeviceSyncInfo, SaveStatus, SyncConflict, SlotDeleteInfo } from "../../types";
import { core } from "../../theme/coreTokens";
import { formatRelativeTime as formatRelative } from "../../utils/formatters";

export const MUTED_COLOR = core.hint;

/** Display a slot name, labelling the null/empty (legacy) slot explicitly */
export function displaySlot(slot: string | null | undefined): string {
  if (slot === null || slot === undefined || slot === "") return "Legacy";
  return slot;
}

/** Format a relative time string (e.g. "5m ago", "2h ago") from an ISO string */
export function formatRelativeTime(isoStr: string | null): string {
  return formatRelative(isoStr, "", "");
}

/** Pick the most recently synced device from a device_syncs array, or null */
export function pickLastSyncer(syncs: DeviceSyncInfo[] | undefined): DeviceSyncInfo | null {
  if (!syncs || syncs.length === 0) return null;
  return syncs.reduce<DeviceSyncInfo | null>((latest, ds) => {
    if (!latest) return ds;
    if (!ds.last_synced_at) return latest;
    if (!latest.last_synced_at) return ds;
    return ds.last_synced_at > latest.last_synced_at ? ds : latest;
  }, null);
}

/** What the page calls the machine it runs on, wherever RomM would show its registered device name. */
export const THIS_DEVICE_LABEL = "This PC";
/** A save another device uploaded, when no name for that device is known. */
export const OTHER_DEVICE_LABEL = "Another device";

/**
 * The name to show for the device of a sync record: "This PC" when it is this
 * device's own registration (*thisDeviceId*, `SaveStatus.device_id`), the
 * registered name for any other device, null when there is no record.
 */
export function deviceLabel(
  syncer: Pick<DeviceSyncInfo, "device_id" | "device_name"> | null | undefined,
  thisDeviceId: string | null | undefined,
): string | null {
  if (!syncer) return null;
  if (thisDeviceId && syncer.device_id === thisDeviceId) return THIS_DEVICE_LABEL;
  return syncer.device_name || null;
}

/**
 * Format the per-save attribution+checkmark segment for the sync-time line.
 *
 * A save this device uploaded is "This PC" and one another device uploaded is
 * "Another device": the latest sync record is not the uploader, so its name
 * would name the wrong machine. With no upload flag, the latest record's device
 * is named (`deviceLabel`). "uploaded by us" is really "by this plugin
 * installation": a copied state.json would claim local ownership.
 *
 * Reused between `renderSaveFileRow` and `renderVersionRow`. The checkmark marks
 * an actually-synced file, so `renderSaveFileRow` passes `showCheck=false` for a
 * file with pending upload/download work — a failed post-exit sync must not
 * render a ✓ (#1334). Version rows keep the default (`showCheck=true`): the ✓
 * there is the per-version attribution marker, not a live sync verdict.
 */
export function formatAttributionSegment(
  uploadedByUs: boolean | null | undefined,
  syncer: Pick<DeviceSyncInfo, "device_id" | "device_name"> | null | undefined,
  thisDeviceId: string | null | undefined,
  showCheck = true,
): string | null {
  const check = showCheck ? " ✓" : "";
  if (uploadedByUs === true) return `${THIS_DEVICE_LABEL}${check}`;
  if (uploadedByUs === false) return `${OTHER_DEVICE_LABEL}${check}`;
  const name = deviceLabel(syncer, thisDeviceId);
  if (name) return `${name}${check}`;
  return showCheck ? "✓" : null;
}

/**
 * Pick the toast body to surface when `get_slot_delete_info` returned
 * success=false. The frontend uses this to refuse the destructive confirm
 * modal and explain why — most importantly the `server_unreachable` branch,
 * which guards against confirming a wipe of a slot we never inspected.
 */
export function slotDeleteFailureToast(info: SlotDeleteInfo): string {
  if (info.reason === "active_slot" || info.is_active) {
    return "Cannot delete the active slot. Switch to a different slot first.";
  }
  if (info.reason === "server_unreachable") {
    return info.message ?? "Cannot inspect slot — RomM server is not reachable";
  }
  return info.message ?? "Cannot delete this slot";
}

/** Map a save file status to color and label */
export function statusLabel(status: string, lastSyncAt: string | null): { color: string; label: string } {
  switch (status) {
    case "synced":
    case "skip":
      return { color: core.success, label: "Synced" };
    case "upload":
      return { color: core.warning, label: "Local changes" };
    case "download":
      return { color: core.warning, label: "Server newer" };
    case "conflict":
      return { color: core.crimsonText, label: "Conflict" };
    case "unknown":
      return { color: core.hint, label: "Status unknown" };
    default:
      if (lastSyncAt) return { color: core.success, label: "Synced" };
      return { color: core.hint, label: "Not synced" };
  }
}

/**
 * Build the active slot's sync-summary header line.
 *
 * Returns the empty (null) state for inactive slots or missing status. When
 * the backend signals `server_query_failed`, short-circuits instead of running
 * the matrix-derived classification (which would read an empty server list as
 * "ready to upload"). Only an explicit `server_query_reason` of
 * `server_unreachable` may say so in the text — on an answered 404 that would
 * be false (#1570).
 *
 * The summary is derived from the per-file matrix statuses so it can never
 * disagree with the per-file badges (`statusLabel`): any file pending upload
 * shows amber "Local changes", any file the server has newer shows amber
 * "Server newer", and only an all-synced slot shows a green "Synced …". A
 * failed post-exit upload therefore reads as "Local changes", not a false
 * green ✓ (#1334).
 */
export function computeSyncSummary(
  isActive: boolean,
  saveStatus: SaveStatus | null,
  conflicts: SyncConflict[],
): { syncSummaryText: string | null; syncSummaryColor: string } {
  if (!isActive || !saveStatus) return { syncSummaryText: null, syncSummaryColor: MUTED_COLOR };

  if (saveStatus.server_query_failed) {
    const text =
      saveStatus.server_query_reason === "server_unreachable" ? "Server unreachable" : "Save status unavailable";
    return { syncSummaryText: text, syncSummaryColor: MUTED_COLOR };
  }

  const hasConflict = conflicts.length > 0;
  const files = saveStatus.files;

  if (hasConflict) return { syncSummaryText: "Conflict detected", syncSummaryColor: core.crimsonText };
  if (files.length === 0) return { syncSummaryText: "No saves found", syncSummaryColor: MUTED_COLOR };
  if (files.some((f) => f.status === "upload")) {
    return { syncSummaryText: "Local changes", syncSummaryColor: core.warning };
  }
  if (files.some((f) => f.status === "download")) {
    return { syncSummaryText: "Server newer", syncSummaryColor: core.warning };
  }
  if (saveStatus.last_sync_check_at) {
    const rel = formatRelativeTime(saveStatus.last_sync_check_at);
    return {
      syncSummaryText: rel === "just now" ? "Synced just now" : `Synced ${rel}`,
      syncSummaryColor: core.success,
    };
  }
  return { syncSummaryText: "Not synced", syncSummaryColor: MUTED_COLOR };
}
