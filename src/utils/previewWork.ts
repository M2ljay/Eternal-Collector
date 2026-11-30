/**
 * What a sync preview would do, for the main page's card and for an automatic
 * sync deciding whether it may apply without asking.
 */

import type { SyncPreview } from "../types";

/**
 * Whether *preview* has anything for Apply Sync to do — the condition the card's
 * Apply button, its coverage/estimate lines and its expiry countdown all hang
 * off. A preview with nothing to apply is still a card ("Everything is up to
 * date."), just one with no work and therefore no deadline worth showing.
 */
export function previewHasChanges(preview: SyncPreview): boolean {
  const s = preview.summary;
  return (
    s.new_count + s.changed_count + s.remove_count > 0 ||
    !!(s.collection_diff?.added.length || s.collection_diff?.removed.length) ||
    !!s.platform_collection_diff?.has_changes ||
    // Cover-only work (#1386): the refresh pass runs inside the apply, so an
    // empty shortcut delta with pending cover updates must still offer Apply —
    // the old "no changes" short-circuit stranded changed covers forever.
    (s.cover_refresh_count ?? 0) > 0 ||
    // Unstamped platforms (#1416): a late-ack-recovered platform needs a
    // 0-delta apply run to re-stamp itself and heal the lingering
    // "interrupted" status, so offer Apply even when every change count is zero.
    (s.restamp_platform_count ?? 0) > 0
  );
}

/** How many games applying *preview* would take out of Steam (`remove_count` already holds those on a platform turned off). */
export function previewRemovals(preview: SyncPreview): number {
  return preview.summary.remove_count;
}
