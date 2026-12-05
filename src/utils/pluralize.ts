/**
 * Count-with-noun formatting for UI count lines. Turns a number and a singular
 * noun into "N noun" / "N nouns" with correct English pluralization (exactly 1
 * stays singular). Regular "+s" plural only — nouns with irregular plurals need
 * their own handling. The plugin's UI is English only, so these are the only
 * plural rules it needs.
 */

/** ``count`` + a space + ``singular``, appending an ``s`` unless ``count`` is 1. */
export function pluralize(count: number, singular: string): string {
  return `${count} ${singular}${count === 1 ? "" : "s"}`;
}

/**
 * A player count as metadata gives it ("1", "2", "1-4", "2+") written with the
 * noun that agrees: "1 player", "2 players", "1-4 players". Text that already
 * names players is returned as it is; an empty value is null.
 */
export function playerCountLabel(raw: string | null | undefined): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  if (/player/i.test(text)) return text;
  return `${text} ${text === "1" ? "player" : "players"}`;
}
