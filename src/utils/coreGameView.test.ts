import { afterEach, describe, expect, it } from "vitest";
import {
  coreGameView,
  currentPlayBarLayout,
  playBarLayout,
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

describe("romTabFor", () => {
  it("keeps a tab id and an extension key as they are", () => {
    for (const t of ROM_TABS) expect(romTabFor(t.id)).toBe(t.id);
    expect(romTabFor("ext:forge.mods")).toBe("ext:forge.mods");
  });

  it("opens the tab that holds a pane of an earlier build", () => {
    expect(romTabFor("info")).toBe("activity");
    expect(romTabFor("achievements")).toBe("activity");
    expect(romTabFor("saves")).toBe("stuff");
    expect(romTabFor("media")).toBe("stuff");
    expect(romTabFor("details")).toBe("gameinfo");
    expect(romTabFor("bios")).toBe("gameinfo");
  });

  it("answers null for anything else", () => {
    expect(romTabFor(undefined)).toBeNull();
    expect(romTabFor("")).toBeNull();
    expect(romTabFor("nowhere")).toBeNull();
  });
});
