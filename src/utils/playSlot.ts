/**
 * The play bar's Play slot on Windows, for every state of the ROM page's button that is not Play or Install:
 * downloading, paused, extracting, starting, ready, uninstalling, launching, syncing saves, a save conflict and a
 * running game. Core 3.4.19's game page contract (`CORE_PLAY_BUTTON` in Eternal Core's `coreUiStyles.ts`) gives Play
 * one slot, 126 x 42, so Play and the stats never move: every other state draws in the same slot, in Core's colours,
 * with a label chosen to fit it. Contract: `docs/architecture/rom-game-page.md`, "The play slot".
 */

/** The slot and its parts. The menu part (a chevron, a cancel X or a busy throbber) sits inside the 126px. */
export const PLAY_SLOT = {
  widthPx: 126,
  heightPx: 42,
  radiusPx: 4,
  fill: "#23282E",
  text: "#FFFFFF",
  progress: "#E0314A",
  divider: "#000000",
  menuPx: 36,
  dividerPx: 1,
  padXPx: 10,
  fontPx: 16,
  fontWeight: 600,
  throbberPx: 16,
  throbberGapPx: 6,
  /** The stop button beside a running game's Resume: square, the slot's height, this far from the slot. */
  stopPx: 42,
  stopGapPx: 8,
} as const;

/** One way to say a state: its text, and whether the throbber is drawn before it. */
export interface SlotLabel {
  text: string;
  throbber?: boolean;
}

// Widths in em of Motiva Sans (Steam's UI face) at weight 600, rounded up so an estimate never under-measures.
const NARROW = new Set("iljI.,:;!'|");
const SEMI = new Set("ftr /()-");
const WIDE = new Set("mwMW%");
const DIGITS = new Set("0123456789");

function charEm(ch: string): number {
  if (NARROW.has(ch)) return 0.3;
  if (SEMI.has(ch)) return 0.4;
  if (WIDE.has(ch)) return 0.9;
  if (ch === "…") return 0.85;
  if (DIGITS.has(ch)) return 0.6;
  if (ch >= "A" && ch <= "Z") return 0.7;
  return 0.58;
}

/** A label's width in px at `fontPx`: a deliberate over-estimate, so a label said to fit does fit. */
export function estimateTextPx(text: string, fontPx: number = PLAY_SLOT.fontPx): number {
  let em = 0;
  for (const ch of text) em += charEm(ch);
  return em * fontPx;
}

/** The room for a label: the slot, less the menu part when there is one, less the padding. */
export function labelRoomPx(withMenu: boolean): number {
  const main = PLAY_SLOT.widthPx - (withMenu ? PLAY_SLOT.menuPx + PLAY_SLOT.dividerPx : 0);
  return main - 2 * PLAY_SLOT.padXPx;
}

/** The first label that fits `roomPx`, else the last (the shortest a caller offers). */
export function fitSlotLabel(candidates: SlotLabel[], roomPx: number, fontPx: number = PLAY_SLOT.fontPx): SlotLabel {
  const throbber = PLAY_SLOT.throbberPx + PLAY_SLOT.throbberGapPx;
  for (const c of candidates) {
    if (estimateTextPx(c.text, fontPx) + (c.throbber ? throbber : 0) <= roomPx) return c;
  }
  return candidates[candidates.length - 1] ?? { text: "" };
}

/** The progress as a whole percentage, 0..100. */
export function percent(fraction: number): number {
  if (!Number.isFinite(fraction) || fraction <= 0) return 0;
  return Math.min(100, Math.floor(fraction * 100));
}

/** "800 / 993 MB": whole numbers up to GB, one decimal from there, the unit on the total only. */
export function compactProgress(done: number, total: number): string {
  const KB = 1024;
  const MB = KB * 1024;
  const GB = MB * 1024;
  if (total >= GB) return `${(done / GB).toFixed(1)} / ${(total / GB).toFixed(1)} GB`;
  if (total >= MB) return `${Math.floor(done / MB)} / ${Math.round(total / MB)} MB`;
  if (total >= KB) return `${Math.floor(done / KB)} / ${Math.round(total / KB)} KB`;
  return `${done} / ${total} B`;
}

/** What the slot says while a download runs: the bytes when they fit, else the percentage. */
export function downloadLabels(done: number, total: number): SlotLabel[] {
  const pct = `${percent(total > 0 ? done / total : 0)}%`;
  return total > 0 ? [{ text: compactProgress(done, total) }, { text: pct }] : [{ text: pct }];
}

/** Paused: the word and the percentage, else the word. */
export function pausedLabels(fraction: number): SlotLabel[] {
  return [{ text: `Paused ${percent(fraction)}%` }, { text: "Paused" }];
}

/** Extracting a multi-file download: the word and the percentage, else the percentage. */
export function extractingLabels(fraction: number): SlotLabel[] {
  const pct = `${percent(fraction)}%`;
  return [{ text: `Extracting ${pct}` }, { text: `Unpacking ${pct}` }, { text: pct }];
}

/** Install as Core draws it (`CORE_PLAY_BUTTON`): 126px wide, 12px padding, an 18px label, a 20px glyph 12px before it. */
const CORE_INSTALL = { fontPx: 18, padXPx: 12, glyphPx: 20, glyphGapPx: 12 } as const;

/**
 * The idle Install button's label in Core's slot, and whether its glyph is drawn: "Install" with the glyph; a longer
 * state ("Use Existing Files", "Starting…") without it, shortened to what fits.
 */
export function installLabel(dlLabel: string): { text: string; glyph: boolean } {
  if (dlLabel === "Download") return { text: "Install", glyph: true };
  const room = PLAY_SLOT.widthPx - 2 * CORE_INSTALL.padXPx;
  const candidates: SlotLabel[] =
    dlLabel === "Use Existing Files"
      ? [{ text: dlLabel }, { text: "Use Files" }]
      : [{ text: dlLabel.replace(/\.\.\.$/, "…") }];
  return { text: fitSlotLabel(candidates, room, CORE_INSTALL.fontPx).text, glyph: false };
}
