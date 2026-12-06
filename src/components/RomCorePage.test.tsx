import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { showModal } from "@decky/ui";
import { BUILTIN_CARD_ORDER, romOverviewCards, saveSyncChip, type RomOverviewCardsProps } from "./RomOverviewCards";
import { ExtensionOverviewCards } from "./GamePageExtensions";
import { RomMediaTab } from "./RomMediaTab";
import { SaveSyncIcon } from "./icons";
import { consoleFamily, core } from "../theme/coreTokens";
import {
  corePageCss,
  CORE_PAGE_CLASS,
  CORE_STARS_CLASS,
  GAME_VIEW,
  GAME_VIEW_CLASS,
  HERO_TINT,
} from "../utils/corePageStyles";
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
  it("draws Core's starfield on screen two unless Core's own canvas is already there", () => {
    const css = corePageCss();
    expect(CORE_STARS_CLASS).toBe("romm-core-stars");
    expect(css).toContain(
      `.${CORE_PAGE_CLASS} > .romm-core-stars { display: block; position: absolute; inset: 0; width: 100%; height: 100%; z-index: -1; pointer-events: none; }`,
    );
    expect(css).toContain(`.${CORE_PAGE_CLASS}[data-core-ui-host="1"] > .romm-core-stars { display: none; }`);
  });

  it("keeps screen two, the Core UI host, painted black and holding no art", () => {
    const css = corePageCss();
    expect(css).toMatch(new RegExp(`\\.${CORE_PAGE_CLASS} \\{[^}]*background-color: #000000`));
  });

  it("no longer paints a tiled or drifting star image", () => {
    const css = corePageCss();
    expect(css).not.toContain("romm-stars-drift");
    expect(css).not.toContain("data:image/svg+xml");
    expect(css).not.toMatch(/\.romm-core-stars \{[^}]*background-image/);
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

  it("draws Core's play bar: compact Play, plain icons at the far end, no chip", () => {
    const css = corePageCss();
    expect(css).toMatch(/\.romm-native-play,[^{]*\{[^}]*min-width: 140px !important; max-width: 170px !important;/);
    // Play and Install are primary buttons: gunmetal at rest, Core's crimson and a white short line only on focus.
    const B = ":not\\(#romm-primary-a\\):not\\(#romm-primary-b\\)";
    for (const cls of ["romm-native-play", "romm-native-install"]) {
      expect(css).toMatch(
        new RegExp(
          `\\.${cls}${B}[^{]*\\{ background-color: #2A2F36 !important; background-image: none !important; color: ${core.steel} !important;`,
        ),
      );
      expect(css).toMatch(
        new RegExp(
          `\\.${cls}\\.gpfocus${B}[^{]*\\{ background-color: #E0314A !important; background-image: none !important; color: #FFFFFF !important;`,
        ),
      );
      expect(css).toMatch(
        new RegExp(
          `\\.${cls}\\.gpfocus${B}::after[^{]*\\{ content: "" !important; display: block !important; position: absolute !important; left: 50% !important; bottom: 4px !important; top: auto !important; width: 28px !important; height: 3px !important; margin-left: -14px !important; border-radius: 3px !important; background: #FFFFFF !important;`,
        ),
      );
    }
    expect(css).not.toMatch(/\.romm-native-play[^{]*\{[^}]*background: #D7263D/);
    expect(css).toMatch(/\.core-favorite-btn\.gpfocus \{ background-color: #4B545D !important;[^}]*calc\(100% - 4px\)/);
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

  it("draws cards with Core's 8px corners whose focus is Core's row: grey, a crimson bar on the left, never a ring", () => {
    const css = corePageCss();
    expect(css).toMatch(/\.romm-core-card \{[^}]*border-radius: 8px !important/);
    for (const cls of ["romm-core-card", "romm-panel-section"]) {
      expect(css).toMatch(
        new RegExp(
          `\\.${cls}\\.gpfocus \\{ background-color: #4B545D !important; background-image: [^;]*#E0314A[^}]*background-position: 0 0, 0 0, 6px 50% !important;[^}]*box-shadow: none !important; transform: none !important`,
        ),
      );
    }
    // No inset-shadow bar (it bent into a crescent on rounded corners) and no lift anywhere.
    expect(css).not.toContain("inset 0 -3px");
    expect(css).not.toContain("translateY");
    expect(css).not.toContain("outline: 2px solid");
    expect(css).not.toContain("--core-radius-float");
    expect(css).not.toMatch(/glow|text-shadow: (?!none)/);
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
    // The open tab changes colour and gains the marker only: no fill of its own.
    expect(css).toMatch(/\.romm-tab\.romm-tab-active \{ color: #FFFFFF !important; \}/);
    expect(css).toMatch(
      /\.romm-tab\.romm-tab-active \.romm-tab-label::after \{ opacity: 1; background: #E0314A; border-radius: 2px; \}/,
    );
    // Focused, a tab is Core's grey plate; its line is the same marker, not a second one.
    expect(css).toMatch(
      /\.romm-tab\.gpfocus \{ background-color: #4B545D !important;[^}]*background-image: none !important; \}/,
    );
    expect(css).toMatch(/\.romm-tab-label::after \{[^}]*width: 28px; height: 3px;/);
  });

  // Core 3.4.15 queue, items 10 and 12: one short line per tab, INSIDE the tab's box (it sat 8px under the label,
  // below the plate). The label is not a containing block, so the marker is placed against the tab itself.
  it("puts the tab's one short line inside the tab's box, 4px up from its bottom edge", () => {
    const css = corePageCss();
    expect(css).toMatch(/\.romm-tab \{ position: relative;/);
    expect(css).toMatch(/\.romm-tab-label \{ position: static;/);
    expect(css).toMatch(/\.romm-tab-label::after \{ content: ""; position: absolute; left: 50%; bottom: 4px;/);
    expect(css).not.toContain("bottom: -8px");
  });

  // Core 3.4.15 queue, items 9 and 30: the tint behind the play bar left the art unshaded at the screen's edges.
  it("darkens behind the play bar and footer across the whole screen width, under the play bar and the logo", () => {
    const css = corePageCss();
    expect(css).toContain(
      `.${GAME_VIEW_CLASS}::before { content: ""; position: absolute; z-index: 0; pointer-events: none; left: calc(50% - 50vw); width: 100vw; top: calc(-1 * 30vh); height: calc(30vh + var(--romm-gv-playbar, 80px) + var(--romm-gv-footer, 40px)); background: ${HERO_TINT.gradient}; }`,
    );
    expect(css).toMatch(/\.romm-core-playbar \{ position: relative; z-index: 1; \}/);
  });

  // Core 3.4.15 queue, item 9: the Install label sat off-centre, far from its icon.
  it("centres Play's and Install's icon and label as one group", () => {
    const css = corePageCss();
    expect(css).toMatch(
      /:is\(\.romm-native-play, \.romm-native-install\) \{ display: flex !important; flex-direction: row !important; align-items: center !important; justify-content: center !important; gap: 12px !important;/,
    );
    expect(css).toMatch(
      /:is\(\.romm-native-play, \.romm-native-install\) > \* \{ flex: 0 0 auto !important; width: auto !important;/,
    );
  });

  it("draws the version, disc and executable pickers as Core's play bar icon buttons, short line on focus", () => {
    const css = corePageCss();
    expect(css).toMatch(
      /\.romm-core-playbar \.romm-disc-btn \{ height: 48px !important;[^}]*background: transparent !important; color: #C9D1D9 !important; border: 0 !important; border-radius: 9px !important;/,
    );
    expect(css).toMatch(
      /\.romm-core-playbar \.romm-disc-btn\.gpfocus \{ background-color: #4B545D !important;[^}]*background-size: 100% 100%, 100% 100%, 25px 3px !important;/,
    );
  });

  // Core 3.4.15 (owner decision): no large gunmetal boxes; items sit on the starfield under small grey caps headings,
  // and only the focused item takes the grey plate.
  it("puts screen two's items straight on the starfield, under small grey caps headings", () => {
    const css = corePageCss();
    for (const cls of ["romm-core-card", "romm-panel-section"]) {
      expect(css).toMatch(new RegExp(`\\.${cls} \\{[^}]*background: transparent !important;`));
    }
    for (const cls of [
      "romm-core-panel",
      "romm-ext-card",
      "romm-core-panel-strip",
      "romm-cheevo-latest",
      "romm-cheevo-row",
      "romm-slot-panel",
    ]) {
      expect(css).toMatch(new RegExp(`\\.${cls} \\{[^}]*background: transparent;`));
    }
    expect(css).toMatch(
      /\.romm-core-heading \{[^}]*font-size: 12px; font-weight: 700;[^}]*color: #9AA4AE; text-transform: uppercase;/,
    );
    expect(css).not.toMatch(/\.romm-(core-card|panel-section|core-panel|ext-card) \{[^}]*background: #1A1D21/i);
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
      /\.romm-wizard-btn:is\([^)]*\) \{ background-color: #4B545D !important;[^}]*calc\(100% - 4px\)[^}]*transform: none !important/,
    );
    // The slot in use is a platinum tag, not a crimson underline that reads as focus.
    expect(css).toMatch(
      /\.romm-slot-badge-active \{ background: #D6DCE4 !important; color: #000000 !important; box-shadow: none; \}/,
    );
  });

  it("takes the focus colours from Core when it publishes them", () => {
    const host = globalThis as unknown as Record<symbol, unknown>;
    host[Symbol.for("core.gameView")] = { version: 2, style: { focus: { fill: "#505A64", bar: "#FF0040" } } };
    try {
      const css = corePageCss();
      expect(css).toMatch(
        /\.romm-core-card\.gpfocus \{ background-color: #505A64 !important; background-image: [^;]*#FF0040/,
      );
      expect(css).not.toMatch(/\.romm-core-card\.gpfocus \{ background-color: #4B545D/);
    } finally {
      delete host[Symbol.for("core.gameView")];
    }
  });

  it("gives anything focused on screen two without a rule of its own Core's row, never the old outline ring", () => {
    expect(corePageCss()).toMatch(
      /:where\(\.romm-core-page\) \.gpfocus \{ background-color: #4B545D !important;[^}]*outline: none !important/,
    );
  });

  it("lays cards out from the top, so titles side by side sit at the same height", () => {
    const css = corePageCss();
    expect(css).toMatch(
      /\.romm-core-card \{ display: flex !important; flex-direction: column; justify-content: flex-start !important;[^}]*padding: 20px 22px !important;/,
    );
    expect(css).toMatch(/\.romm-core-card-title \{[^}]*line-height: 22px;/);
  });

  it("keeps Game Info's button row 12px clear of the ROM file card", () => {
    expect(corePageCss()).toMatch(/\.romm-gi-buttons \{[^}]*margin-bottom: 12px; \}/);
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
