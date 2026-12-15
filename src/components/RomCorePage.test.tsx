import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { showModal } from "@decky/ui";
import { ExtensionOverviewCards, HIDDEN_CARDS } from "./GamePageExtensions";
import { RomMediaTab } from "./RomMediaTab";
import { consoleFamily } from "../theme/coreTokens";
import {
  corePageCss,
  BIOS_WARNING,
  CORE_PAGE_CLASS,
  CORE_STARS_CLASS,
  GAME_VIEW,
  PLAY_ROW,
  GAME_VIEW_CLASS,
  HERO_TINT,
  OWN_BUTTON_CLASSES,
} from "../utils/corePageStyles";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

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

  it("draws nothing of its own: no Save sync card, and no grid without registered cards", () => {
    const { container } = render(<ExtensionOverviewCards entries={[]} ctx={ctx} />);
    expect(container.textContent).toBe("");
    expect(container.querySelector(".romm-core-cards")).toBeNull();
  });

  it("places registered cards by order, Core's How long to beat first", () => {
    const { container } = render(
      <ExtensionOverviewCards
        entries={[card("club", 40), card("core.hltb", 50), card("late", undefined), card("early", 20)]}
        ctx={ctx}
      />,
    );
    const order = Array.from(container.querySelectorAll(".romm-ext-card")).map((el) =>
      el.getAttribute("data-extension-id"),
    );
    expect(order).toEqual(["core.hltb", "early", "club", "late"]);
  });

  it("leaves Forge's Mods card off Activity: the Mods tab carries it", () => {
    expect(HIDDEN_CARDS.has("forge.mods.card")).toBe(true);
    const { container } = render(
      <ExtensionOverviewCards entries={[card("forge.mods.card", 20), card("club", 40)]} ctx={ctx} />,
    );
    expect(container.querySelector('[data-extension-id="forge.mods.card"]')).toBeNull();
    expect(container.querySelector('[data-extension-id="club"]')).not.toBeNull();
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
    // 0.34.11 (Core 3.4.25): hidden only while Core's own canvas is live (Core's sibling before it, data-core-ui-live),
    // never on the host mark alone. Order on the TV (tour 3.4.24, json/30-game-rom.json, div.romm-core-page):
    // canvas[data-core-ui-stars] first, then div.romm-core-scrim, then canvas.romm-core-stars.
    expect(css).toContain(
      `.${CORE_PAGE_CLASS} > canvas[data-core-ui-stars][data-core-ui-live] ~ .romm-core-stars { display: none; }`,
    );
    expect(css).not.toContain(`[data-core-ui-host="1"] > .romm-core-stars`);
  });

  it("hides its own stars only while Core's canvas is live, never on the host mark alone (the TV's page order)", () => {
    const style = document.createElement("style");
    style.textContent = corePageCss();
    document.head.appendChild(style);
    const page = document.createElement("div");
    page.className = CORE_PAGE_CLASS;
    page.setAttribute("data-core-ui-host", "1");
    const core = document.createElement("canvas");
    core.setAttribute("data-core-ui-stars", "collector-rom-page");
    const scrim = document.createElement("div");
    scrim.className = "romm-core-scrim";
    const ours = document.createElement("canvas");
    ours.className = CORE_STARS_CLASS;
    page.append(core, scrim, ours);
    document.body.appendChild(page);
    try {
      // Marked as a host, Core's canvas not live (off screen, or never drawn): our stars show.
      expect(getComputedStyle(ours).display).toBe("block");
      core.setAttribute("data-core-ui-live", "1");
      expect(getComputedStyle(ours).display).toBe("none");
      core.removeAttribute("data-core-ui-live");
      expect(getComputedStyle(ours).display).toBe("block");
    } finally {
      page.remove();
      style.remove();
    }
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

  it("draws the missing-BIOS warning as a quiet gunmetal chip that gives way before the stats (Core 3.4.20)", () => {
    expect(BIOS_WARNING).toMatchObject({ fill: "#23282E", text: "#9AA3AE", accent: "#E0314A" });
    const css = corePageCss();
    const rest = /\.romm-core-playbar \.romm-bios-warning \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rest).toContain("flex: 0 1000 auto !important");
    expect(rest).toContain("background: #23282E !important");
    expect(rest).toContain("color: #9AA3AE !important");
    expect(rest).toContain("height: 36px !important");
    expect(rest).not.toMatch(/E0314A|box-shadow: 0/);
    expect(css).toMatch(/\.romm-bios-warning-dot \{[^}]*width: 6px; height: 6px;[^}]*background: #E0314A;/);
    // Focus: Core's #4B545D plate and the 28 x 3 crimson line inside, no ring.
    const focus = /\.romm-bios-warning:is\(\.gpfocus, :focus-visible\) \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(focus).toContain("background-color: #4B545D !important");
    expect(focus).toContain("background-size: 100% 100%, 100% 100%, 25px 3px !important");
    expect(focus).toContain("#E0314A");
    expect(focus).toContain("box-shadow: none !important");
    expect(focus).toContain("outline: none !important");
    // The stats keep their own shrink factor, far below the warning's.
    expect(css).toMatch(/\.romm-core-playbar \.romm-stats \{ flex: 0 1 auto;/);
  });

  it("draws The Collector's Mods tab as Option B: hairline rows on the starfield, Core's row focus (AC4)", () => {
    const css = corePageCss();
    const rule = (re: RegExp) => re.exec(css)?.[1] ?? "";
    const rowRule = rule(/\.romm-mods-row \{([^}]*)\}/);
    expect(rowRule).toContain("background: transparent !important");
    expect(rowRule).toContain("border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important");
    const focus = rule(/\.romm-mods-row\.gpfocus \{([^}]*)\}/);
    expect(focus).toContain("background-color: #4B545D !important");
    expect(focus).toContain("#E0314A");
    expect(rule(/\.romm-mods-head \{([^}]*)\}/)).toContain("border-bottom: 1px solid rgba(255, 255, 255, 0.08)");
    expect(rule(/\.romm-mods-btn:is\(\.gpfocus, :focus-visible\) \{([^}]*)\}/)).toContain("background-size");
  });

  it("draws every non-Play state in Core's 126 x 42 Play slot, in Core's colours (Y19)", () => {
    const css = corePageCss();
    const rule = (re: RegExp) => re.exec(css)?.[1] ?? "";
    const slot = rule(/\.romm-play-slot:not\(#romm-primary-a\):not\(#romm-primary-b\) \{([^}]*)\}/);
    for (const decl of [
      "width: 126px",
      "max-width: 126px",
      "height: 42px",
      "max-height: 42px",
      "border-radius: 4px",
      "background: #23282E",
      "color: #FFFFFF",
      "box-shadow: none",
      "animation: none",
    ]) {
      expect(slot).toContain(`${decl} !important`);
    }
    expect(rule(/\.romm-play-slot-fill \{([^}]*)\}/)).toContain("background: #E0314A !important");
    expect(rule(/> \.romm-play-slot-menu \{ flex([^}]*)\}/)).toContain("border-left: 1px solid #000000 !important");
    const focus = rule(/> \.romm-play-slot-main:is\(\.gpfocus, :focus-visible\), [^{]*\{([^}]*)\}/);
    expect(focus).toContain("background: #4B545D !important");
    expect(focus).toContain("outline: none !important");
    expect(focus).toContain("box-shadow: none !important");
    const line = rule(/:is\(\.gpfocus, :focus-visible\)::after[^{]*\{([^}]*)\}/);
    expect(line).toContain("width: 28px !important");
    expect(line).toContain("height: 3px !important");
    expect(line).toContain("bottom: 4px !important");
    expect(line).toContain("background: #E0314A !important");
    // Resume is a primary: focused, flat crimson with the white short line.
    expect(rule(/\.romm-play-slot-primary:is\(\.gpfocus, :focus-visible\) \{([^}]*)\}/)).toContain(
      "background: #E0314A !important",
    );
    expect(rule(/\.romm-play-slot-primary:is\(\.gpfocus, :focus-visible\)::after \{([^}]*)\}/)).toContain(
      "background: #FFFFFF !important",
    );
    // The stop X: its own square button, the slot's height, 8px beside it; gunmetal at rest, plate + short line on focus.
    expect(rule(/\.romm-play-group:not\(#romm-primary-a\):not\(#romm-primary-b\) \{([^}]*)\}/)).toContain(
      "gap: 8px !important",
    );
    const stop = rule(/> \.romm-play-stop \{([^}]*)\}/);
    for (const decl of [
      "width: 42px",
      "height: 42px",
      "max-height: 42px",
      "background: #23282E",
      "border-radius: 4px",
    ]) {
      expect(stop).toContain(`${decl} !important`);
    }
    expect(rule(/> \.romm-play-stop:is\(\.gpfocus, :focus-visible\) \{([^}]*)\}/)).toContain(
      "background: #4B545D !important",
    );
    expect(rule(/> \.romm-play-stop:is\(\.gpfocus, :focus-visible\)::after \{([^}]*)\}/)).toContain(
      "background: #E0314A !important",
    );
    // No Steam blue, and nothing here reaches a DialogButton or Steam's PlayButton.
    const slotRules = css.split("\n").filter((l) => l.includes("romm-play-slot"));
    expect(slotRules.join("\n")).not.toMatch(/#1a9fff|#3d6ad6|DialogButton|PlayButton/i);
  });

  it("draws Core's play bar: compact Play, plain icons at the far end, no chip", () => {
    const css = corePageCss();
    // Core 3.4.19 locks Play / Install to 126 x 42: no rule here sizes the box itself.
    const locked = /\.(romm-native-play|romm-btn-play|romm-native-install|romm-btn-download-idle)(?![\w-])/;
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      // A class named inside :not() is a button the rule leaves alone, not one it sizes.
      const named = selector!.replace(/:not\([^)]*\)/g, "");
      const onBox = locked.test(named) && !/::|>|\ssvg/.test(named);
      if (onBox) expect(body).not.toMatch(/(^|[\s;])(width|min-width|max-width|height|padding|border-radius):/);
    }
    expect(css).not.toContain("min-width: 140px");
    expect(css).not.toContain("max-width: 170px");
    // Play and Install are primary buttons: Core 3.4.23's gunmetal #23282E with white text at rest, Core's crimson and a white short line only on focus.
    const B = ":not\\(#romm-primary-a\\):not\\(#romm-primary-b\\)";
    for (const cls of ["romm-native-play", "romm-native-install"]) {
      expect(css).toMatch(
        new RegExp(
          `\\.${cls}${B}[^{]*\\{ background-color: #23282E !important; background-image: none !important; color: #FFFFFF !important;`,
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
    expect(css).not.toMatch(/\.romm-native-play[^{]*\{[^}]*background: #E0314A/);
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

  it("takes the play bar's layout from Core when it publishes it, never Play's size", () => {
    const host = globalThis as unknown as Record<symbol, unknown>;
    host[Symbol.for("core.gameView")] = {
      version: 1,
      playBar: { playMinWidth: 126, playHeight: 42, iconsAtEnd: false },
    };
    try {
      // The play slot (Y19) and Community's Start Walkthrough button (Core's strip button, 42px tall) are the only
      // things here at Play's size: their own constants, not Core's published one.
      const css = corePageCss()
        .split("\n")
        .filter((line) => !/romm-play-(slot|group|stop)|romm-walkthrough-btn/.test(line))
        .join("\n");
      expect(css).not.toMatch(/min-width: 126|height: 42/);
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
    expect(css).toMatch(/button\.DialogButton:not\(\.romm-bios-warning, [^{]*\{[^}]*border-radius: 9px !important/);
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
    // Steam's section headings: Title Case, 18px / 500, on the starfield; the grey caps stay for kickers.
    expect(css).toMatch(
      /\.romm-core-heading \{[^}]*font-size: 18px; font-weight: 500;[^}]*color: #FFFFFF; text-transform: none;/,
    );
    expect(css).toMatch(
      /\.romm-core-label \{ font-size: 12px; font-weight: 700; letter-spacing: 0\.5px; text-transform: uppercase; color: #9AA4AE; \}/,
    );
    expect(css).toMatch(/\.romm-cheevo-section-title \{[^}]*text-transform: uppercase; color: #9AA4AE;/);
    expect(css).not.toMatch(/\.romm-(core-card|panel-section|core-panel|ext-card) \{[^}]*background: #1A1D21/i);
  });

  it("draws the achievement progress as Steam's: a visible track with Core's crimson fill", () => {
    const css = corePageCss();
    expect(css).toMatch(/\.romm-cheevo-progress-bar \{[^}]*flex: 1 1 auto;[^}]*background: #2A2F36;/);
    expect(css).toMatch(/\.romm-cheevo-progress-fill \{ height: 100%; background: #E0314A; \}/);
  });

  it("draws Community's own Walkthrough & Guides pane in Core's layout: crimson strip, pills, hairline rows (Core 3.4.24)", () => {
    const css = corePageCss();
    expect(css).not.toContain("romm-community-card");
    expect(css).toMatch(
      /\.romm-walkthrough-strip \{[^}]*background: rgba\(224, 49, 74, 0\.09\); border: 1px solid rgba\(224, 49, 74, 0\.24\);/,
    );
    expect(css).toMatch(
      /\.romm-walkthrough-btn:not\(#romm-primary-a\):not\(#romm-primary-b\) \{ background-color: #23282E !important;/,
    );
    expect(css).toMatch(
      /\.romm-walkthrough-btn\.gpfocus:not\(#romm-primary-a\):not\(#romm-primary-b\)[^{]*\{ background-color: #E0314A !important;/,
    );
    expect(css).toMatch(
      /\.romm-guide-pill \{[^}]*border-radius: 999px !important;[^}]*background: rgba\(255, 255, 255, 0\.06\) !important;/,
    );
    expect(css).toMatch(/\.romm-guide-pill\[data-pressed="true"\] \{[^}]*color: #FFFFFF !important/);
    expect(css).toMatch(
      /\.romm-guide-row \{[^}]*border-bottom: 1px solid rgba\(255, 255, 255, 0\.07\) !important;[^}]*background: transparent !important;/,
    );
    expect(css).toMatch(/\.romm-guide-row:is\(\.gpfocus, :focus-visible\) \{ background-color: #4B545D !important;/);
    expect(css).toMatch(/\.romm-cloud-row\.gpfocus \{ background-color: #4B545D !important;/);
  });

  it("puts Play where Steam's play bar does: the row 16px under the bar's top, Play centred in its holder (Core 3.4.24)", () => {
    expect(PLAY_ROW).toEqual({ topPx: 16 });
    const css = corePageCss();
    expect(css).toMatch(
      /\.romm-core-playbar \{[^}]*padding: 16px 2\.8vw var\(--romm-gv-footer, 40px\) !important;[^}]*align-items: flex-start;/,
    );
    expect(css).toContain(
      ".romm-core-playbar :is(.romm-native-play, .romm-btn-play, .romm-native-install, .romm-btn-download-idle, .romm-play-slot, .romm-play-group) { align-self: center !important; }",
    );
  });

  it("makes screen two one view tall, the tab row at its top and the tab content in a scroller of its own", () => {
    const css = corePageCss();
    expect(css).toContain(".romm-core-below { padding: 8px 2.8vw 0; }");
    // Not sticky: a row pinned in Steam's page scroller covered the element
    // Steam scrolled focus to.
    expect(css).not.toContain("sticky");
    expect(css).toMatch(/\.romm-tab-bar \{ position: relative;[^}]*height: 98px;[^}]*padding: 40px 0 0 !important;/);
    // Core 3.4.19 draws the row's black backing: the row's own background never outranks it.
    expect(css).not.toMatch(/\.romm-tab-bar \{[^}]*background: transparent !important/);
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

  it("follows Core 3.4.19's parity for the tab row's offset and the heading when Core publishes it", () => {
    const host = globalThis as unknown as Record<symbol, unknown>;
    host[Symbol.for("core.gameView")] = {
      version: 3,
      parity: { tabs: { topInsetPx: 44 }, heading: { fontPx: 20, fontWeight: 600, color: "#F0F0F0" } },
    };
    try {
      const css = corePageCss();
      expect(css).toMatch(/\.romm-tab-bar \{[^}]*height: 102px;[^}]*padding: 44px 0 0 !important;/);
      expect(css).toContain(".romm-core-below { padding: 4px 2.8vw 0; }");
      expect(css).toMatch(/\.romm-core-heading \{[^}]*font-size: 20px; font-weight: 600;[^}]*color: #F0F0F0;/);
    } finally {
      delete host[Symbol.for("core.gameView")];
    }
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
    const own = OWN_BUTTON_CLASSES.map((c) => `.${c}`).join(", ");
    expect(corePageCss()).toContain(
      `.romm-core-page button.DialogButton:not(${own}):not([style*="background"]) { background: #2A2F36 !important;`,
    );
    expect(corePageCss()).not.toMatch(/\[class[*^$~|]?=/);
  });

  it("names every DialogButton class of the plugin's own in the plain-button exclusion", () => {
    const missing: string[] = [];
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return walk(path);
        return name.endsWith(".tsx") && !name.endsWith(".test.tsx") ? [path] : [];
      });
    for (const file of walk(join(__dirname))) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/<DialogButton\b[^<]*?className=\{?([^}>]*)/g)) {
        const classes = [...(m[1] ?? "").matchAll(/romm-[a-z0-9-]+/g)].map((c) => c[0]);
        const named = classes.length === 0 || classes.some((c) => OWN_BUTTON_CLASSES.includes(c));
        if (!named) missing.push(`${file}: ${classes.join(" ")}`);
      }
    }
    expect(missing).toEqual([]);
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
