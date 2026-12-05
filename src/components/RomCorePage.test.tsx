import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { showModal } from "@decky/ui";
import { BUILTIN_CARD_ORDER, romOverviewCards, saveSyncChip, type RomOverviewCardsProps } from "./RomOverviewCards";
import { ExtensionOverviewCards } from "./GamePageExtensions";
import { RomMediaTab } from "./RomMediaTab";
import { SaveSyncIcon } from "./icons";
import { consoleFamily, core } from "../theme/coreTokens";
import { corePageCss, starfieldSvg, CORE_PAGE_CLASS, GAME_VIEW, GAME_VIEW_CLASS } from "../utils/corePageStyles";
import type { SaveStatus } from "../types";

function status(display?: "synced" | "pending" | "conflict" | "none"): SaveStatus {
  return {
    rom_id: 1,
    files: [],
    playtime: { total_seconds: 0, session_count: 0, last_session_start: null, last_session_duration_sec: null },
    device_id: "d",
    last_sync_check_at: null,
    ...(display ? { save_sync_display: { status: display, label: "", last_sync_at: null } } : {}),
  } as unknown as SaveStatus;
}

describe("consoleFamily", () => {
  it.each([
    ["psx", "playstation"],
    ["PS2", "playstation"],
    ["snes", "nintendo"],
    ["3ds", "nintendo"],
    ["genesis-slash-megadrive", "sega"],
    ["xbox360", "xbox"],
    ["neogeoaes", "retro"],
    ["", "retro"],
  ])("%s is %s", (slug, family) => {
    expect(consoleFamily(slug)).toBe(family);
  });
});

describe("saveSyncChip", () => {
  it("says Off when save sync is off, whatever the status", () => {
    expect(saveSyncChip(false, status("synced"), 0).label).toBe("Off");
  });

  it("puts a conflict first, crimson with white text", () => {
    expect(saveSyncChip(true, status("synced"), 1)).toEqual({
      label: "Conflict",
      background: core.crimson,
      color: core.white,
    });
  });

  it("draws done in Core's success green, waiting quiet, crimson only for a conflict", () => {
    expect(saveSyncChip(true, status("synced"), 0)).toEqual({
      label: "Synced with RomM",
      background: core.success,
      color: core.black,
    });
    expect(saveSyncChip(true, status("pending"), 0)).toEqual({
      label: "Waiting to sync",
      background: core.gunmetalRaised,
      color: core.steel,
    });
  });

  it("does not claim anything before a status has been read", () => {
    expect(saveSyncChip(true, null, 0).label).toBe("Not checked yet");
    expect(saveSyncChip(true, status("none"), 0).label).toBe("No saves yet");
  });
});

describe("Overview cards", () => {
  const ctx = {
    appId: 5,
    romId: 1,
    name: "x",
    platformSlug: "snes",
    platformName: "SNES",
    installed: true,
    locale: "en",
  };
  const props = (over: Partial<RomOverviewCardsProps> = {}): RomOverviewCardsProps => ({
    saveSyncEnabled: true,
    saveStatus: status("synced"),
    conflictCount: 0,
    onOpenTab: vi.fn(),
    ...over,
  });

  it("draws only the Save sync card of its own (the achievements have their own section), and it opens Your stuff", () => {
    const onOpenTab = vi.fn();
    expect(romOverviewCards(props({ onOpenTab })).map((c) => c.key)).toEqual(["saves"]);
    const { getByText } = render(
      <ExtensionOverviewCards entries={[]} ctx={ctx} builtins={romOverviewCards(props({ onOpenTab }))} />,
    );
    fireEvent.click(getByText("Save sync"));
    expect(onOpenTab).toHaveBeenLastCalledWith("stuff");
  });

  it("does not open a Saves tab that save sync being off has removed", () => {
    const onOpenTab = vi.fn();
    const { getByText } = render(
      <ExtensionOverviewCards
        entries={[]}
        ctx={ctx}
        builtins={romOverviewCards(props({ saveSyncEnabled: false, saveStatus: null, onOpenTab }))}
      />,
    );
    fireEvent.click(getByText("Save sync"));
    expect(onOpenTab).not.toHaveBeenCalled();
  });

  it("places registered cards among its own by order: Core's How long to beat first, Mods at 20, Club at 40", () => {
    const card = (id: string, order: number | undefined) => ({
      seq: order ?? 0,
      revision: 0,
      extension: {
        id,
        kind: "overviewCard" as const,
        label: id,
        ...(order === undefined ? {} : { order }),
        render: () => id.toUpperCase(),
      },
    });
    const { container } = render(
      <ExtensionOverviewCards
        entries={[card("club", 40), card("core.hltb", 50), card("forge.mods.card", 20), card("late", undefined)]}
        ctx={ctx}
        builtins={romOverviewCards(props())}
      />,
    );
    const order = Array.from(container.querySelectorAll(".romm-core-card-slot, .romm-ext-card")).map(
      (el) => el.getAttribute("data-extension-id") ?? el.textContent.slice(0, 10),
    );
    // Core's How long to beat comes first whatever its order (Core's game view contract).
    expect(order).toEqual(["core.hltb", "forge.mods.card", "Save syncS", "club", "late"]);
    expect(BUILTIN_CARD_ORDER).toEqual({ achievements: 10, saves: 30 });
  });
});

describe("RomMediaTab", () => {
  it("shows the cover and opens the artwork picker for this ROM", () => {
    vi.mocked(showModal).mockClear();
    const { container, getByText } = render(
      <RomMediaTab appId={5} romId={42} romName="Super Metroid" coverBase64="AAAA" />,
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe("data:image/png;base64,AAAA");
    fireEvent.click(getByText("Choose artwork…"));
    const modal = vi.mocked(showModal).mock.calls[0]?.[0] as { props: { romId: number; appId: number } };
    expect(modal.props).toMatchObject({ romId: 42, appId: 5 });
  });

  it("says so when there is no cover yet", () => {
    const { container } = render(<RomMediaTab appId={5} romId={42} romName="x" coverBase64={null} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("No cover yet.");
  });
});

describe("corePageCss", () => {
  it("keeps every star at or under Core UI's 24% ceiling", () => {
    const opacities = [...starfieldSvg().matchAll(/fill-opacity='([\d.]+)'/g)].map((m) => Number(m[1]));
    expect(opacities.length).toBeGreaterThan(0);
    expect(Math.max(...opacities)).toBeLessThanOrEqual(0.24);
  });

  it("paints the still starfield only while Core UI is on, and steps aside for Core's own", () => {
    const css = corePageCss();
    expect(css).toContain(`.${CORE_PAGE_CLASS} > .romm-core-stars { display: none;`);
    expect(css).toContain(`html[data-core-ui] .${CORE_PAGE_CLASS}:not([data-core-ui-host="1"]) > .romm-core-stars`);
  });

  it("keeps screen two, the Core UI host, painted black and holding no art", () => {
    const css = corePageCss();
    expect(css).toMatch(new RegExp(`\\.${CORE_PAGE_CLASS} \\{[^}]*background-color: #000000`));
    expect(css).toMatch(/\.romm-core-stars \{[^}]*top: 0;/);
  });

  it("scopes every rule to the ROM page", () => {
    const rules = corePageCss()
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.includes("{"));
    for (const rule of rules) {
      expect(rule.includes(`.${GAME_VIEW_CLASS}`) || rule.includes(`.${CORE_PAGE_CLASS}`)).toBe(true);
    }
  });

  it("lays screen one out like Clean Gameview, on ROM pages only", () => {
    expect(GAME_VIEW).toEqual({ playbar: 80, footer: 40, logo: 120, brightness: 0.6 });
    const css = corePageCss();
    expect(css).toContain(
      ".romm-core-playbar { height: calc(var(--romm-gv-playbar, 80px) + var(--romm-gv-footer, 40px))",
    );
    expect(css).toMatch(/\.romm-core-playbar \{[^}]*background: transparent !important/);
  });

  it("draws Core's play bar: compact crimson Play that lifts, plain icons at the far end, no chip", () => {
    const css = corePageCss();
    expect(css).toMatch(/\.romm-native-play,[^{]*\{[^}]*min-width: 140px !important; max-width: 170px !important;/);
    expect(css).toMatch(
      /\.romm-native-play\.gpfocus[^{]*\{ box-shadow: none !important; outline: none !important;[^}]*translateY\(-2px\)/,
    );
    expect(css).not.toContain("0 0 0 3px");
    expect(css).toMatch(/\.romm-native-menu-btn, [^{]*\.core-favorite-btn \{[^}]*background: transparent !important/);
    expect(css).toMatch(/\.romm-core-icons \{[^}]*margin-left: auto !important/);
    // Steam's stacked stats: a 12px / 700 uppercase label over a 16px / 500 value, both hint grey.
    expect(css).toMatch(
      /\.romm-stat-label \{ font-size: 12px; font-weight: 700; letter-spacing: 0\.5px; text-transform: uppercase; line-height: 22px; color: #9AA4AE/i,
    );
    expect(css).toMatch(/\.romm-stat-value \{ font-size: 16px; font-weight: 500; line-height: 20px; color: #9AA4AE/i);
    expect(css).not.toContain("romm-stat-line");
    expect(css).not.toContain("romm-core-chip");
  });

  it("takes the play bar's measures from Core when it publishes them", () => {
    const host = globalThis as unknown as Record<symbol, unknown>;
    host[Symbol.for("core.gameView")] = { version: 1, playBar: { playMinWidth: "150px", iconsAtEnd: false } };
    try {
      const css = corePageCss();
      expect(css).toContain("min-width: 150px !important; max-width: 170px !important;");
      expect(css).not.toMatch(/\.romm-core-icons \{[^}]*margin-left: auto/);
    } finally {
      delete host[Symbol.for("core.gameView")];
    }
  });

  it("draws cards with Core's 8px corners whose focus is raised, lifted and marked by an inset crimson bar, never a ring", () => {
    const css = corePageCss();
    expect(css).toMatch(/\.romm-core-card \{[^}]*border-radius: 8px !important/);
    expect(css).toMatch(
      /\.romm-core-card\.gpfocus \{ background: #2A2F36 !important; outline: none !important; box-shadow: inset 0 -3px 0 #D7263D !important; transform: translateY\(-2px\)/,
    );
    expect(css).not.toContain("outline: 2px solid");
    expect(css).not.toContain("--core-radius-float");
    expect(css).not.toMatch(/glow|text-shadow/);
  });

  it("rounds screen two by Core's middle ground and keeps the play bar square", () => {
    const css = corePageCss();
    expect(css).toMatch(/\.romm-panel-section \{[^}]*border-radius: 8px !important/);
    expect(css).toMatch(/\.romm-core-panel \{[^}]*border-radius: 8px;/);
    expect(css).toMatch(/\.romm-ext-card \{[^}]*border-radius: 8px;/);
    expect(css).toMatch(/\.romm-gi-cover \{[^}]*border-radius: 10px;/);
    expect(css).toMatch(/\.romm-tab \{[^}]*border-radius: 9px !important/);
    expect(css).toMatch(/button\.DialogButton:not\(\[class\*="romm-"\]\)[^{]*\{[^}]*border-radius: 9px !important/);
    expect(css).toMatch(/\.romm-core-playbar \{[^}]*border-radius: 0 !important/);
    expect(css).not.toMatch(/\.romm-(core-card|panel-section|core-panel|ext-card) \{[^}]*border-radius: 0/);
  });

  it("gives every Game Info feature row the same platinum line icon", () => {
    const css = corePageCss();
    expect(css).toMatch(/\.romm-gi-feature \{ display: flex; align-items: center; gap: 10px;/);
    expect(css).toMatch(
      /\.romm-gi-feature-icon \{ flex: 0 0 20px; width: 20px; height: 20px; display: block; color: rgba\(214, 220, 228, 0\.7\); \}/,
    );
  });

  it("letters the tabs as Steam does and marks the open one by its underline alone", () => {
    const css = corePageCss();
    expect(css).toMatch(
      /\.romm-tab \{[^}]*font-size: 12px !important; font-weight: 700 !important; letter-spacing: 0\.5px !important; text-transform: uppercase !important; line-height: 24px !important;/,
    );
    expect(css).not.toMatch(/\.romm-tab-active \{/);
    expect(css).toMatch(/\.romm-tab\.romm-tab-active \.romm-tab-label::after \{ opacity: 1; background: #D7263D; \}/);
    expect(css).toMatch(/\.romm-tab-label::after \{[^}]*width: 28px; height: 3px;/);
  });

  it("makes screen two one view tall, the tab row at its top and the tab content in a scroller of its own", () => {
    const css = corePageCss();
    expect(css).toContain(".romm-core-below { padding: 8px 2.8vw 0; }");
    // Not sticky: a row pinned in Steam's page scroller covered the element
    // Steam scrolled focus to.
    expect(css).not.toContain("sticky");
    expect(css).toMatch(/\.romm-tab-bar \{ position: relative;[^}]*height: 98px;[^}]*padding: 40px 0 0 !important;/);
    expect(css).toMatch(/\.romm-tab \{[^}]*padding: 0 16px !important; height: 34px !important;/);
    // One view tall (plus the 8px lead, so the tabs rest 52px from the top as
    // Steam's do): the page scroller's end is screen two, never a point past it.
    expect(css).toMatch(
      /\.romm-core-page \{[^}]*height: calc\(100vh \+ 8px\);[^}]*display: flex; flex-direction: column; overflow: hidden;/,
    );
    expect(css).not.toMatch(/\.romm-core-page \{[^}]*min-height/);
    expect(css).toMatch(
      /\.romm-core-page > \.romm-core-holder \{ flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; \}/,
    );
    expect(css).toMatch(/\.romm-core-page \.romm-core-holder > \* \{ flex: 0 0 auto; \}/);
    // The tab content scrolls in its own box and clears the 40px footer at its end.
    expect(css).toMatch(
      /\.romm-core-page \.romm-core-holder > \.romm-tab-content \{ flex: 1 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain;[^}]*padding-bottom: calc\(var\(--romm-gv-footer, 40px\) \+ 48px\) !important; \}/,
    );
  });

  it("draws the saves in a panel with 16px text and raised buttons, never a crimson ring", () => {
    const css = corePageCss();
    expect(css).toMatch(/\.romm-saves-panel :is\(div, span, button\) \{ font-size: 16px !important;/);
    expect(css).toMatch(
      /\.romm-wizard-btn \{ background: #2A2F36 !important;[^}]*border: 0 !important; border-radius: 9px !important; outline: none !important;/,
    );
    expect(css).toMatch(
      /\.romm-wizard-btn:is\([^)]*\) \{[^}]*box-shadow: inset 0 -3px 0 #D7263D !important; transform: translateY\(-2px\)/,
    );
  });

  it("lets an extension card's text wrap instead of cutting it off", () => {
    expect(corePageCss()).toContain(".romm-ext-card :is(div, span) { white-space: normal !important;");
  });

  it("hides an Overview card whose extension draws nothing", () => {
    expect(corePageCss()).toMatch(/\.romm-ext-card:empty[^{]*\{ display: none; \}/);
  });

  it("paints only plain buttons in Core's style, not rows or buttons with their own fill", () => {
    expect(corePageCss()).toContain(
      '.romm-core-page button.DialogButton:not([class*="romm-"]):not([style*="background"]) { background: #2A2F36 !important;',
    );
  });

  it("takes screen two's measures and the scrim from Core when it publishes them", () => {
    const host = globalThis as unknown as Record<symbol, unknown>;
    host[Symbol.for("core.gameView")] = {
      version: 1,
      pageStyle: { tabFontPx: 13, scrim: "rgba(0, 0, 0, 0.5)", tabRowGapPx: "nope" },
    };
    try {
      const css = corePageCss();
      expect(css).toContain("font-size: 13px !important;");
      expect(css).toContain("background: rgba(0, 0, 0, 0.5);");
      expect(css).toContain(".romm-core-below { padding: 8px 2.8vw 0; }");
    } finally {
      delete host[Symbol.for("core.gameView")];
    }
  });
});

describe("SaveSyncIcon", () => {
  it.each([
    [false, "synced", "off"],
    [true, "synced", "synced"],
    [true, "pending", "pending"],
    [true, "conflict", "conflict"],
    [true, null, "unknown"],
  ] as const)("enabled=%s status=%s is drawn as %s", (enabled, value, shown) => {
    const { container } = render(<SaveSyncIcon enabled={enabled} status={value} />);
    const svg = container.querySelector("svg")!;
    expect(svg.dataset.saveSync).toBe(shown);
    expect(svg.getAttribute("stroke")).toBe(shown === "conflict" ? "#EA5A68" : "currentColor");
  });
});
