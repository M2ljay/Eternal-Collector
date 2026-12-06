/**
 * What Eternal Core publishes for game views — `window[Symbol.for("core.gameView")]`
 * — read for The Collector's ROM page, and the page's own five tabs.
 *
 * Core (3.3.12 and later) draws the Favorite star and the How long to beat card
 * on Steam game pages and publishes the same React components, so a ROM page can
 * show them in its own play bar and Game Info. Core 3.3.13 adds the play bar's
 * layout values (`playBar`); `pageStyle` (screen two's measures),
 * `openWalkthrough` and, from 3.4.10, the focus standard (`style.focus`) are read
 * when Core publishes them. Everything here answers `null` / the defaults when
 * Core is absent, is a different shape, or throws: the ROM page then draws
 * without Core's parts. Contract: `docs/architecture/rom-game-page.md`.
 */

import type { ComponentType } from "react";
import { DEFAULT_FOCUS, focusStyle, type CoreFocusStyle } from "./coreFocus";

export const CORE_GAME_VIEW_SYMBOL = Symbol.for("core.gameView");

export interface CoreHltbCardProps {
  appId: number;
  name?: string;
  rom?: boolean;
  placement: "activity" | "info" | "rom";
}

export interface CoreFavoriteButtonProps {
  appId: number;
}

/** The play bar's measures, as CSS values. */
export interface CorePlayBarLayout {
  /** Play / Install: sized to its content between these. */
  playMinWidth: string;
  playMaxWidth: string;
  playHeight: string;
  /** Joins the stats into one line. */
  statSeparator: string;
  /** The icon group sits at the far end of the bar. */
  iconsAtEnd: boolean;
}

/** Core 3.3.13's compact play bar; used whenever Core publishes no `playBar`. */
export const DEFAULT_PLAY_BAR: CorePlayBarLayout = {
  playMinWidth: "140px",
  playMaxWidth: "170px",
  playHeight: "48px",
  statSeparator: " · ",
  iconsAtEnd: true,
};

/**
 * Screen two's measures and Steam's typography, as Steam draws its own game page
 * under Core. The defaults are measured from Steam's page on the TV (Core UI
 * snapshots of 2026-11-29, app 2161700, 1348 x 758 view); Core may publish its
 * own as `pageStyle` (numbers in px, colours as `#rrggbb`), each value checked.
 */
export interface CorePageStyle {
  /** Gap between the play bar's bottom and the tab row at rest (Steam: 48). */
  tabRowGapPx: number;
  /** The top bar's height over a pinned tab row (Steam: 40). */
  topInsetPx: number;
  /** The tab row and one tab (Steam: 58 and 34; the tab 12 below the row's top). */
  tabRowHeightPx: number;
  tabHeightPx: number;
  tabPadXPx: number;
  tabGapPx: number;
  /** Steam's tab lettering: 12px / 700, uppercase, 0.5px letter-spacing, 24px line. */
  tabFontPx: number;
  tabWeight: number;
  tabLetterSpacingPx: number;
  /** The open tab's marker: 28 x 3, centred under the label. */
  markerWidthPx: number;
  markerHeightPx: number;
  /** First content under the tab row (Steam: 8), between sections (24). */
  contentTopPx: number;
  sectionGapPx: number;
  /** A section's heading: 18px / 500 white in a 32px box. */
  headingPx: number;
  headingWeight: number;
  /** The stats: a 12px / 700 uppercase label (22px line) over a 16px / 500 value (20px line), 24 apart. */
  statLabelPx: number;
  statValuePx: number;
  statValueWeight: number;
  statsGapPx: number;
  /** Colours of the stat label and value (both hint grey on Steam's page today). */
  statLabelColor: string;
  statValueColor: string;
  /** The space between two icon buttons (Steam: 18, a 10px holder margin plus an 8px gap). */
  iconGapPx: number;
  /** The Play glyph (Steam: 17 x 19 inside a 24px box). */
  playGlyphPx: number;
  /**
   * The dark layer under screen two's content and over whatever Steam draws
   * behind the page (its pale blurred background showed through on the TV);
   * Core publishes the value it gives Steam's pages.
   */
  scrim: string;
}

export const DEFAULT_PAGE_STYLE: CorePageStyle = {
  tabRowGapPx: 48,
  topInsetPx: 40,
  tabRowHeightPx: 58,
  tabHeightPx: 34,
  tabPadXPx: 16,
  tabGapPx: 2,
  tabFontPx: 12,
  tabWeight: 700,
  tabLetterSpacingPx: 0.5,
  markerWidthPx: 28,
  markerHeightPx: 3,
  contentTopPx: 8,
  sectionGapPx: 24,
  headingPx: 18,
  headingWeight: 500,
  statLabelPx: 12,
  statValuePx: 16,
  statValueWeight: 500,
  statsGapPx: 24,
  statLabelColor: "#9AA4AE",
  statValueColor: "#9AA4AE",
  iconGapPx: 18,
  playGlyphPx: 24,
  scrim: "rgba(0, 0, 0, 0.72)",
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const RGBA = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)$/;

/** Core's published page style, each value checked (a number within 0..1000, a colour as #rrggbb, the scrim as rgb()/rgba()); anything else takes the default. */
export function pageStyle(raw: unknown): CorePageStyle {
  if (typeof raw !== "object" || raw === null) return DEFAULT_PAGE_STYLE;
  const p = raw as Record<string, unknown>;
  const out = { ...DEFAULT_PAGE_STYLE } as Record<string, number | string>;
  for (const [key, fallback] of Object.entries(DEFAULT_PAGE_STYLE)) {
    const value = p[key];
    if (typeof fallback === "number") {
      out[key] = typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1000 ? value : fallback;
    } else if (key === "scrim") {
      out[key] = typeof value === "string" && RGBA.test(value) ? value : fallback;
    } else {
      out[key] = typeof value === "string" && HEX.test(value) ? value : fallback;
    }
  }
  return out as unknown as CorePageStyle;
}

export interface CoreGameView {
  readonly version: number;
  readonly HowLongToBeat: ComponentType<CoreHltbCardProps> | null;
  readonly FavoriteButton: ComponentType<CoreFavoriteButtonProps> | null;
  readonly playBar: CorePlayBarLayout;
  readonly pageStyle: CorePageStyle;
  /** Core's focus standard (`style.focus`, Core 3.4.10), checked; the same values by default. */
  readonly focus: CoreFocusStyle;
  /** Core's YouTube walkthrough search in Steam's browser; null when Core does not publish it. */
  readonly openWalkthrough: ((title: string, platform?: string) => boolean) | null;
}

const CSS_VALUE = /^[\w\s.%()+\-,]{1,40}$/;

function cssValue(value: unknown, fallback: string): string {
  return typeof value === "string" && CSS_VALUE.test(value) ? value : fallback;
}

function componentOf<P>(value: unknown): ComponentType<P> | null {
  return typeof value === "function" ? (value as ComponentType<P>) : null;
}

/** The play bar layout Core publishes, each value checked; a missing or odd value takes the default. */
export function playBarLayout(raw: unknown): CorePlayBarLayout {
  if (typeof raw !== "object" || raw === null) return DEFAULT_PLAY_BAR;
  const p = raw as Record<string, unknown>;
  return {
    playMinWidth: cssValue(p.playMinWidth, DEFAULT_PLAY_BAR.playMinWidth),
    playMaxWidth: cssValue(p.playMaxWidth, DEFAULT_PLAY_BAR.playMaxWidth),
    playHeight: cssValue(p.playHeight, DEFAULT_PLAY_BAR.playHeight),
    statSeparator:
      typeof p.statSeparator === "string" && p.statSeparator.length > 0 && p.statSeparator.length <= 5
        ? p.statSeparator
        : DEFAULT_PLAY_BAR.statSeparator,
    iconsAtEnd: typeof p.iconsAtEnd === "boolean" ? p.iconsAtEnd : DEFAULT_PLAY_BAR.iconsAtEnd,
  };
}

function styleField(style: unknown, key: string): unknown {
  return typeof style === "object" && style !== null ? (style as Record<string, unknown>)[key] : undefined;
}

/** Core's published game view, or null when Core is not loaded (or publishes something else). */
export function coreGameView(): CoreGameView | null {
  let raw: unknown;
  try {
    raw = (globalThis as unknown as Record<symbol, unknown>)[CORE_GAME_VIEW_SYMBOL];
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const view = raw as Record<string, unknown>;
  if (typeof view.version !== "number" || view.version < 1) return null;
  return {
    version: view.version,
    HowLongToBeat: componentOf<CoreHltbCardProps>(view.HowLongToBeat),
    FavoriteButton: componentOf<CoreFavoriteButtonProps>(view.FavoriteButton),
    playBar: playBarLayout(view.playBar),
    pageStyle: pageStyle(view.pageStyle ?? view.style),
    focus: focusStyle(styleField(view.style, "focus")),
    openWalkthrough:
      typeof view.openWalkthrough === "function"
        ? (view.openWalkthrough as (title: string, platform?: string) => boolean)
        : null,
  };
}

/** Screen two's measures to draw now: Core's when it publishes them, else Steam's as measured. */
export function currentPageStyle(): CorePageStyle {
  return coreGameView()?.pageStyle ?? DEFAULT_PAGE_STYLE;
}

/** The focus standard to draw now: Core's when it publishes it, else the same values as Core's defaults. */
export function currentFocusStyle(): CoreFocusStyle {
  return coreGameView()?.focus ?? DEFAULT_FOCUS;
}

/** The play bar layout to draw now: Core's when it publishes one, else the defaults. */
export function currentPlayBarLayout(): CorePlayBarLayout {
  return coreGameView()?.playBar ?? DEFAULT_PLAY_BAR;
}

/**
 * The ROM page's own tabs, in Steam's order and Steam's (English) words: the
 * labels Steam draws on its game page ("Your stuff" with a small s). Extension
 * tabs (Forge's Mods) always follow Game Info.
 */
export const ROM_TABS = [
  { id: "activity", label: "Activity" },
  { id: "stuff", label: "Your stuff" },
  { id: "community", label: "Community" },
  { id: "gameinfo", label: "Game Info" },
] as const;

export type RomTabId = (typeof ROM_TABS)[number]["id"];

export const DEFAULT_ROM_TAB: RomTabId = "activity";

/**
 * Where a pane lives among the five tabs. The pane names are the tabs of
 * earlier builds (still sent by `romm_tab_switch` and the Overview cards), so a
 * request for one opens the tab that holds it now.
 */
const PANE_TAB: Record<string, RomTabId> = {
  info: "activity",
  overview: "activity",
  achievements: "stuff",
  saves: "stuff",
  media: "stuff",
  content: "stuff",
  guides: "community",
  details: "gameinfo",
  bios: "gameinfo",
  properties: "gameinfo",
};

/**
 * The pane names that open Game Info's Properties view rather than its main
 * view: the technical details (ROM file, emulator, BIOS, save-sync slots and
 * files, updates and DLC) live there, as a Steam game's do in its Properties.
 */
const PROPERTIES_PANES = new Set(["properties", "bios"]);

/** Whether a request for *id* opens Game Info's Properties view. */
export function opensProperties(id: unknown): boolean {
  return typeof id === "string" && PROPERTIES_PANES.has(id);
}

/**
 * The tab LB (-1) or RB (+1) opens from *active* among *tabs*; null at either
 * end, where Steam's tabbed page stops rather than wrapping.
 */
export function adjacentTab(tabs: readonly string[], active: string, step: -1 | 1): string | null {
  const at = tabs.indexOf(active);
  if (at < 0) return tabs[0] ?? null;
  return tabs[at + step] ?? null;
}

/** The tab to open for *id*: a tab id as is, a pane name mapped, an extension key as is; anything else is null. */
export function romTabFor(id: unknown): string | null {
  if (typeof id !== "string" || id === "") return null;
  if (id.startsWith("ext:")) return id;
  if (ROM_TABS.some((t) => t.id === id)) return id;
  return PANE_TAB[id] ?? null;
}
