import type { EntryKind } from "../types";

/** Short English month names, January first. */
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Format a Unix timestamp (seconds) as a coarse human-readable date.
 *  Returns "Never" for zero/negative, "Today"/"Yesterday"/"Xd ago" for recent,
 *  and "DD. Mon." (or "DD. Mon. YYYY" if not the current year) for older. */
export function formatLastPlayed(timestamp: number): string {
  if (!timestamp || timestamp <= 0) return "Never";
  const date = new Date(timestamp * 1000);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;

  const day = date.getDate();
  const month = MONTHS[date.getMonth()];
  const year = date.getFullYear();
  if (year === now.getFullYear()) return `${day}. ${month}.`;
  return `${day}. ${month}. ${year}`;
}

/** Format a byte count as a human-readable string (e.g. "12.4 KB", "1.23 GB"). Empty string for null. */
export function formatBytes(bytes: number | null): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Format a duration in minutes as a compact playtime string. */
export function formatPlaytime(minutes: number): string {
  if (!minutes || minutes <= 0) return "None";
  if (minutes < 60) return `${minutes} Min`;
  const hours = Math.floor(minutes / 60);
  const remainingMin = minutes % 60;
  if (remainingMin === 0) return hours === 1 ? "1 Hour" : `${hours} Hours`;
  return `${hours}h ${remainingMin}m`;
}

/** A byte count, or "unknown" when there is none (a size of 0 is not a real answer here). */
export function formatSizeOrUnknown(bytes: number | null): string {
  if (bytes == null || bytes === 0) return "unknown";
  return formatBytes(bytes);
}

/**
 * An ISO-8601 time as "just now" / "5m ago" / "3h ago" / "12 Mar". `none` is the
 * answer for no time at all, `invalid` for one that does not parse.
 */
export function formatRelativeTime(isoStr: string | null, none: string, invalid: string): string {
  if (!isoStr) return none;
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return invalid;
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffMin < 1440) return `${Math.floor(diffMin / 60)}h ago`;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

export function formatTimestamp(iso: string | null): string {
  if (!iso) return "unknown";
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

/**
 * Format the status line for the "Uninstall All Installed ROMs" action.
 * Always shows the count of removed ROMs; appends an "(N errors)" suffix when
 * the backend reported any per-ROM failures.
 */
export function formatUninstallStatus(removedCount: number, errorCount: number): string {
  const baseMsg = `Removed ${removedCount} ROMs`;
  return errorCount > 0 ? `${baseMsg} (${errorCount} errors)` : baseMsg;
}

/**
 * Format an ISO-8601 timestamp as a coarse "Xm ago" label, recomputed at call time.
 * Mirrors what the backend used to emit but stays fresh between fetches —
 * the backend now ships only the raw ISO timestamp.
 *
 * Returns `null` when the input cannot be parsed; callers decide the fallback label.
 */
export function formatTimeAgo(iso: string): string | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffMin < 1440) return `${Math.floor(diffMin / 60)}h ago`;
  return `${Math.floor(diffMin / 1440)}d ago`;
}

/** The same span written out, as Steam's cloud status reads ("just now", "1 hour ago", "3 days ago"); null for a bad date. */
export function formatTimeAgoLong(iso: string): string | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"} ago`;
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return unit(diffMin, "minute");
  if (diffMin < 1440) return unit(Math.floor(diffMin / 60), "hour");
  return unit(Math.floor(diffMin / 1440), "day");
}

/**
 * What each entry kind is called on screen (#260). One map for every dialog that
 * names one, so a fourth kind cannot be spelled out in one place and left to
 * render as its raw wire value in another: `Record<EntryKind, string>` makes
 * adding one to the wire a type error at every door at once.
 *
 * Absence is deliberately not in here. A kind the backend declined to name is a
 * different question per dialog — one of them never receives such an entry at
 * all, the other has its own word for it — and folding that in would put a
 * policy inside a vocabulary.
 */
export const ENTRY_KIND_LABEL: Record<EntryKind, string> = {
  file: "file",
  dir: "folder",
  link: "shortcut to somewhere else",
};
