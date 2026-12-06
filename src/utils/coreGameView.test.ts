import { afterEach, describe, expect, it } from "vitest";
import {
  adjacentTab,
  coreGameView,
  pageStyle,
  DEFAULT_PAGE_STYLE,
  currentPlayBarLayout,
  playBarLayout,
  opensProperties,
  romTabFor,
  CORE_GAME_VIEW_SYMBOL,
  DEFAULT_PLAY_BAR,
  ROM_TABS,
} from "./coreGameView";

const host = globalThis as unknown as Record<symbol, unknown>;

afterEach(() => {
  delete host[CORE_GAME_VIEW_SYMBOL];
});

describe("coreGameView", () => {
  it("answers null without Core, or when Core publishes something else", () => {
    expect(coreGameView()).toBeNull();
    host[CORE_GAME_VIEW_SYMBOL] = "nope";
    expect(coreGameView()).toBeNull();
    host[CORE_GAME_VIEW_SYMBOL] = { version: 0 };
    expect(coreGameView()).toBeNull();
  });

  it("takes Core's components, and null for anything that is not one", () => {
    const Star = () => null;
    host[CORE_GAME_VIEW_SYMBOL] = { version: 1, FavoriteButton: Star, HowLongToBeat: "not a component" };
    const view = coreGameView()!;
    expect(view.FavoriteButton).toBe(Star);
    expect(view.HowLongToBeat).toBeNull();
    expect(view.playBar).toEqual(DEFAULT_PLAY_BAR);
  });
});

describe("focus", () => {
  it("reads Core's focus standard from its style, and the same values without it", async () => {
    const { DEFAULT_FOCUS } = await import("./coreFocus");
    const { currentFocusStyle } = await import("./coreGameView");
    expect(currentFocusStyle()).toBe(DEFAULT_FOCUS);
    host[CORE_GAME_VIEW_SYMBOL] = { version: 1 };
    expect(coreGameView()!.focus).toBe(DEFAULT_FOCUS);
    host[CORE_GAME_VIEW_SYMBOL] = { version: 2, style: { focus: { fill: "#505A64" } } };
    expect(currentFocusStyle()).toEqual({ ...DEFAULT_FOCUS, fill: "#505A64" });
  });
});

describe("playBarLayout", () => {
  it("is the compact default when Core publishes none", () => {
    expect(playBarLayout(undefined)).toEqual(DEFAULT_PLAY_BAR);
    expect(currentPlayBarLayout()).toEqual(DEFAULT_PLAY_BAR);
  });

  it("takes Core's values, each checked; an odd one keeps its default", () => {
    host[CORE_GAME_VIEW_SYMBOL] = {
      version: 1,
      playBar: {
        playMinWidth: "clamp(140px, 9vw, 170px)",
        playMaxWidth: "} body { display: none",
        playHeight: 56,
        statSeparator: " | ",
        iconsAtEnd: false,
      },
    };
    expect(currentPlayBarLayout()).toEqual({
      playMinWidth: "clamp(140px, 9vw, 170px)",
      playMaxWidth: DEFAULT_PLAY_BAR.playMaxWidth,
      playHeight: DEFAULT_PLAY_BAR.playHeight,
      statSeparator: " | ",
      iconsAtEnd: false,
    });
  });
});

describe("pageStyle", () => {
  it("defaults to Steam's page as measured on the TV", () => {
    expect(pageStyle(undefined)).toBe(DEFAULT_PAGE_STYLE);
    expect(DEFAULT_PAGE_STYLE).toMatchObject({
      tabRowGapPx: 48,
      topInsetPx: 40,
      tabRowHeightPx: 58,
      tabHeightPx: 34,
      tabFontPx: 12,
      tabWeight: 700,
      statLabelPx: 12,
      statValuePx: 16,
      statValueWeight: 500,
      iconGapPx: 18,
    });
  });

  it("takes each published value that checks out and the default for the rest", () => {
    const style = pageStyle({
      tabFontPx: 14,
      statLabelColor: "#123456",
      scrim: "rgba(0, 0, 0, 0.6)",
      tabGapPx: -1,
      headingPx: "18",
    });
    expect(style.tabFontPx).toBe(14);
    expect(style.statLabelColor).toBe("#123456");
    expect(style.scrim).toBe("rgba(0, 0, 0, 0.6)");
    expect(style.tabGapPx).toBe(DEFAULT_PAGE_STYLE.tabGapPx);
    expect(style.headingPx).toBe(DEFAULT_PAGE_STYLE.headingPx);
    expect(pageStyle({ scrim: "url(x)" }).scrim).toBe(DEFAULT_PAGE_STYLE.scrim);
    expect(pageStyle({ statValueColor: "red; x" }).statValueColor).toBe(DEFAULT_PAGE_STYLE.statValueColor);
  });
});

describe("adjacentTab", () => {
  it("steps within the tabs and stops at either end", () => {
    expect(adjacentTab(["a", "b", "c"], "b", 1)).toBe("c");
    expect(adjacentTab(["a", "b", "c"], "b", -1)).toBe("a");
    expect(adjacentTab(["a", "b", "c"], "c", 1)).toBeNull();
    expect(adjacentTab(["a", "b", "c"], "a", -1)).toBeNull();
  });
});

describe("romTabFor", () => {
  it("keeps a tab id and an extension key as they are", () => {
    for (const t of ROM_TABS) expect(romTabFor(t.id)).toBe(t.id);
    expect(romTabFor("ext:forge.mods")).toBe("ext:forge.mods");
  });

  it("opens the tab that holds a pane of an earlier build", () => {
    expect(romTabFor("info")).toBe("activity");
    expect(romTabFor("achievements")).toBe("stuff");
    expect(romTabFor("guides")).toBe("community");
    expect(romTabFor("saves")).toBe("stuff");
    expect(romTabFor("media")).toBe("stuff");
    expect(romTabFor("details")).toBe("gameinfo");
    expect(romTabFor("bios")).toBe("gameinfo");
    expect(romTabFor("properties")).toBe("gameinfo");
  });

  it("opens Game Info's Properties view only for the technical panes", () => {
    expect(opensProperties("properties")).toBe(true);
    expect(opensProperties("bios")).toBe(true);
    expect(opensProperties("details")).toBe(false);
    expect(opensProperties("gameinfo")).toBe(false);
    expect(opensProperties("saves")).toBe(false);
    expect(opensProperties(undefined)).toBe(false);
  });

  it("answers null for anything else", () => {
    expect(romTabFor(undefined)).toBeNull();
    expect(romTabFor("")).toBeNull();
    expect(romTabFor("nowhere")).toBeNull();
  });
});
