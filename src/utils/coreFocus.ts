/**
 * Core's one focus standard (Eternal Core 3.4.10, `coreFocus.ts`; CORE-UI.md "One
 * focus standard"), as the ROM page draws it. Core publishes the values as
 * `core.gameView.style.focus`; `focusStyle` checks them value by value and keeps
 * the same numbers as defaults, so the page looks the same with or without Core.
 *
 * Three forms, and nothing else for focus: no lift, ring on a control, glow or
 * inset-shadow underline.
 * - `row`: list-like things (panels, cards, rows): the grey fill and a crimson bar
 *   inside the left edge.
 * - `under`: what cannot take a left bar (buttons in a row, icon buttons, tabs):
 *   the grey fill and a crimson line along the bottom, inside the corners. A
 *   crimson button keeps its fill and takes a white line (`primary`).
 * - `tile`: art (badges, covers): a black gap, then a crimson ring that follows
 *   the element's own corner.
 *
 * The bar and the line are background layers (two round caps and the bar between
 * them), not a box-shadow: an inset shadow on a rounded box bends into a crescent
 * at the corners, which is what Core 3.4.9's tour showed.
 * Contract: `docs/architecture/rom-game-page.md`, "Focus".
 */

export interface CoreFocusStyle {
  fill: string;
  bar: string;
  text: string;
  row: { barWidthPx: number; insetPx: number; endPx: number };
  under: { heightPx: number; bottomPx: number; insetPx: number };
  tile: { ringGapPx: number; ringWidthPx: number };
}

/**
 * `short` (Core 3.4.15 queue, items 10, 12 and 23): compact things (tabs, icon
 * buttons, small buttons) take a SHORT crimson line underneath, centred and
 * inside the box: Core's open-tab marker (SHORT_LINE_PX wide, the `under`
 * line's height and bottom gap), never a line running edge to edge.
 */
export type CoreFocusKind = "row" | "under" | "short" | "tile";

/** The short line's width: Core's open-tab marker. */
export const SHORT_LINE_PX = 28;

export const DEFAULT_FOCUS: CoreFocusStyle = {
  fill: "#4B545D",
  bar: "#E0314A",
  text: "#FFFFFF",
  row: { barWidthPx: 3, insetPx: 6, endPx: 8 },
  under: { heightPx: 3, bottomPx: 4, insetPx: 10 },
  tile: { ringGapPx: 2, ringWidthPx: 3 },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

function colour(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX.test(value) ? value : fallback;
}

function measures<T extends Record<string, number>>(raw: unknown, fallback: T): T {
  if (typeof raw !== "object" || raw === null) return fallback;
  const p = raw as Record<string, unknown>;
  const out = { ...fallback } as Record<string, number>;
  for (const key of Object.keys(fallback)) {
    const value = p[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 64) out[key] = value;
  }
  return out as T;
}

/** Core's published focus values, each checked (colours `#rrggbb`, measures 0..64 px); anything else keeps the default. */
export function focusStyle(raw: unknown): CoreFocusStyle {
  if (typeof raw !== "object" || raw === null) return DEFAULT_FOCUS;
  const p = raw as Record<string, unknown>;
  return {
    fill: colour(p.fill, DEFAULT_FOCUS.fill),
    bar: colour(p.bar, DEFAULT_FOCUS.bar),
    text: colour(p.text, DEFAULT_FOCUS.text),
    row: measures(p.row, DEFAULT_FOCUS.row),
    under: measures(p.under, DEFAULT_FOCUS.under),
    tile: measures(p.tile, DEFAULT_FOCUS.tile),
  };
}

function edgeLayers(color: string, row: CoreFocusStyle["row"]): string[] {
  const r = row.barWidthPx / 2;
  const x = row.insetPx + r;
  const y = row.endPx + r;
  const cap = (at: string) => `radial-gradient(circle at ${x}px ${at}, ${color} ${r}px, transparent ${r + 0.1}px)`;
  return [
    `background-image: ${cap(`${y}px`)}, ${cap(`calc(100% - ${y}px)`)}, linear-gradient(${color}, ${color})`,
    `background-size: 100% 100%, 100% 100%, ${row.barWidthPx}px calc(100% - ${2 * y}px)`,
    `background-position: 0 0, 0 0, ${row.insetPx}px 50%`,
    "background-repeat: no-repeat",
  ];
}

function lineLayers(color: string, under: CoreFocusStyle["under"]): string[] {
  const r = under.heightPx / 2;
  const x = under.insetPx + r;
  const y = under.bottomPx + r;
  const cap = (at: string) =>
    `radial-gradient(circle at ${at} calc(100% - ${y}px), ${color} ${r}px, transparent ${r + 0.1}px)`;
  return [
    `background-image: ${cap(`${x}px`)}, ${cap(`calc(100% - ${x}px)`)}, linear-gradient(${color}, ${color})`,
    `background-size: 100% 100%, 100% 100%, calc(100% - ${2 * x}px) ${under.heightPx}px`,
    `background-position: 0 0, 0 0, 50% calc(100% - ${under.bottomPx}px)`,
    "background-repeat: no-repeat",
  ];
}

function shortLayers(color: string, under: CoreFocusStyle["under"], widthPx: number = SHORT_LINE_PX): string[] {
  const r = under.heightPx / 2;
  const half = widthPx / 2 - r;
  const y = under.bottomPx + r;
  const cap = (dx: string) =>
    `radial-gradient(circle at calc(50% ${dx}) calc(100% - ${y}px), ${color} ${r}px, transparent ${r + 0.1}px)`;
  return [
    `background-image: ${cap(`- ${half}px`)}, ${cap(`+ ${half}px`)}, linear-gradient(${color}, ${color})`,
    `background-size: 100% 100%, 100% 100%, ${widthPx - under.heightPx}px ${under.heightPx}px`,
    `background-position: 0 0, 0 0, 50% calc(100% - ${under.bottomPx}px)`,
    "background-repeat: no-repeat",
  ];
}

/** The ring on art, as a box-shadow value. */
export function focusRing(style: CoreFocusStyle = DEFAULT_FOCUS, color: string = style.bar): string {
  const { ringGapPx, ringWidthPx } = style.tile;
  return `0 0 0 ${ringGapPx}px #000000, 0 0 0 ${ringGapPx + ringWidthPx}px ${color}`;
}

/** What every form clears: whatever another rule drew for focus. */
const CLEARED = ["outline: none", "box-shadow: none", "transform: none", "filter: none", "text-shadow: none"];

export interface FocusOptions {
  /** A crimson (primary) button keeps its fill: pass it here, and `bar` white. */
  fill?: string;
  bar?: string;
  text?: string;
}

/** One form's declarations, each `!important`, joined with `; ` (no braces). */
export function focusCss(
  kind: CoreFocusKind,
  style: CoreFocusStyle = DEFAULT_FOCUS,
  options: FocusOptions = {},
): string {
  const bar = options.bar ?? style.bar;
  let decls: string[];
  if (kind === "tile") {
    decls = ["outline: none", "filter: none", "transform: none", `box-shadow: ${focusRing(style, bar)}`];
  } else {
    const layers =
      kind === "row"
        ? edgeLayers(bar, style.row)
        : kind === "short"
          ? shortLayers(bar, style.under)
          : lineLayers(bar, style.under);
    decls = [
      `background-color: ${options.fill ?? style.fill}`,
      ...layers,
      `color: ${options.text ?? style.text}`,
      ...CLEARED,
    ];
  }
  return decls.map((d) => `${d} !important`).join("; ");
}

/**
 * A crimson button's focus: its own fill kept, a short white line underneath
 * (Core 3.4.15 queue, items 4 and 9: the full-width line looked heavy).
 */
export function primaryFocusCss(fill: string, style: CoreFocusStyle = DEFAULT_FOCUS): string {
  return focusCss("short", style, { fill, bar: "#FFFFFF", text: "#FFFFFF" });
}
