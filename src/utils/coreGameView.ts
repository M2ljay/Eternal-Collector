/**
 * What Eternal Core publishes for game views — `window[Symbol.for("core.gameView")]`
 * — read for The Collector's ROM page, and the page's own five tabs.
 *
 * Core (3.3.12 and later) draws the Favorite star and the How long to beat card
 * on Steam game pages and publishes the same React components, so a ROM page can
 * show them in its own play bar and Game Info. Core 3.3.13 adds the play bar's
 * layout values (`playBar`). Everything here answers `null` / the defaults when
 * Core is absent, is a different shape, or throws: the ROM page then draws
 * without Core's parts. Contract: `docs/architecture/rom-game-page.md`.
 */

import type { ComponentType } from "react";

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

export interface CoreGameView {
  readonly version: number;
  readonly HowLongToBeat: ComponentType<CoreHltbCardProps> | null;
  readonly FavoriteButton: ComponentType<CoreFavoriteButtonProps> | null;
  readonly playBar: CorePlayBarLayout;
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
  };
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
  achievements: "activity",
  saves: "stuff",
  media: "stuff",
  content: "stuff",
  details: "gameinfo",
  bios: "gameinfo",
};

/** The tab to open for *id*: a tab id as is, a pane name mapped, an extension key as is; anything else is null. */
export function romTabFor(id: unknown): string | null {
  if (typeof id !== "string" || id === "") return null;
  if (id.startsWith("ext:")) return id;
  if (ROM_TABS.some((t) => t.id === id)) return id;
  return PANE_TAB[id] ?? null;
}
