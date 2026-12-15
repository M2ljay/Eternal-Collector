/**
 * The Core design for a ROM game page: one stylesheet, injected once into
 * Steam's Big Picture document while a ROM page is open.
 *
 * The layout is Clean Gameview's: screen one is the hero art filling the view
 * (cover, dimmed), the logo locked bottom-left and a transparent play bar above
 * the footer; screen two, one scroll down, is the black Core page. Everything is
 * scoped under `.romm-game-view` (the wrapper the game detail patch puts in place
 * of Steam's overview panel) or reaches Steam's header through
 * `InnerContainer.romm-game-view-host`, the mark the same patch adds to the
 * container's own className when it puts the game view in (Core 3.4.25 AF1: no
 * relational selector, which cost Steam's Library long tasks; the mark is in the
 * React render, so it is there from the first paint and costs nothing per
 * frame), so a Steam game page is never touched. The play bar keeps
 * Steam's own play-section classes, so a rule Core UI writes for Steam's play bar
 * reaches both pages.
 *
 * Black means starfield (Core UI's design rule). Screen two, `.romm-core-page`, is
 * the host Core UI knows (CORE-UI.md, "Hosts from other plugins"): it must keep a
 * painted, non-transparent background, which is how Core tells the plugin still
 * draws it, and it holds no art, so the stars never reach the hero. While Core UI's
 * own canvas in the page is drawn (`canvas[data-core-ui-stars][data-core-ui-live]`:
 * Core sets data-core-ui-live only while the surface is on screen with a size, and
 * its stylesheet hides a canvas without it) its animated field shows; otherwise
 * the page draws Core's own generator itself (`CoreStars`, a canvas at
 * devicePixelRatio), with or without Core UI. The host mark alone
 * (`data-core-ui-host="1"`) is not enough: Core 3.4.24's tour found a host so
 * marked with no Core stars drawn (Assemble's frame, AF6).
 *
 * Screen two follows Steam's own game page under Core, measured from the TV
 * (`currentPageStyle`, Core's published values when present): the tab row 48px
 * under the play bar, screen two one view tall with the tab content in a
 * scroller of its own (as Steam's: see rom-game-page.md), Steam's
 * tab lettering, Core's "middle ground" corners (`coreRadii`: panels and cards
 * 8px, buttons, rows and tabs 9px, covers 10px; the play bar stays square),
 * three text sizes (12px labels, 16px text, 18px Title Case section headings) and one secondary grey.
 *
 * Core 3.4.19's parity (`currentParity`) gives the section heading (Title Case,
 * 18px / 500 white), the kicker (grey caps) and the tab row's 40px offset under
 * the top bar; Core draws that row's black backing. Play / Install
 * (`.romm-native-play`, `.romm-btn-play`, `.romm-native-install`,
 * `.romm-btn-download-idle`) is never sized here: Core locks it to 126 x 42.
 */

import { core, coreRadii, tint } from "../theme/coreTokens";
import { appDetailsClasses, appDetailsHeaderClasses, findSP } from "./deckyUiInternals";
import { coreGameView, currentFocusStyle, currentPageStyle, currentParity, currentPlayBarLayout } from "./coreGameView";
import { focusCss, PRIMARY_BOOST, primaryButtonCss } from "./coreFocus";
import { PLAY_SLOT } from "./playSlot";
import { CORE_STARS_CLASS } from "./coreStarsClass";

export const CORE_PAGE_STYLE_ID = "romm-core-page-styles";
/** The wrapper in place of Steam's overview panel: screen one's play bar, then screen two. */
export const GAME_VIEW_CLASS = "romm-game-view";
/**
 * The mark on Steam's InnerContainer while it holds the game view: added to the container's className by
 * `gameDetailPatch.tsx` in the same render that puts the game view in, so the header rules key off it from the first
 * paint (Core 3.4.25 AF1: no relational selectors in an injected stylesheet).
 */
export const GAME_VIEW_HOST_CLASS = "romm-game-view-host";
/** Screen two: the black page Core UI takes as a Starfield host ("collector-rom-page", CORE-UI.md). */
export const CORE_PAGE_CLASS = "romm-core-page";
/**
 * The plugin's own DialogButtons, which paint their own rest and focus: every `romm-` class a DialogButton carries as
 * its first class. Screen two's plain-button rule leaves them alone by name, not by matching a substring of the class
 * attribute (Core's plugin kit: no class-substring selector in an injected sheet). `:not(a, b)` takes the specificity of one class, as the
 * attribute selector did. `src/components/RomCorePage.test.tsx` fails when a DialogButton under `src/components/` carries
 * a `romm-` class none of these names.
 */
export const OWN_BUTTON_CLASSES: readonly string[] = [
  "romm-bios-warning",
  "romm-btn-cancel",
  "romm-btn-conflict",
  "romm-btn-download",
  "romm-btn-dropdown",
  "romm-btn-play",
  "romm-cheevo-icon",
  "romm-cheevo-row",
  "romm-cloud-row",
  "romm-disc-btn",
  "romm-guide-pill",
  "romm-guide-row",
  "romm-mods-btn",
  "romm-panel-section",
  "romm-slot-header",
  "romm-tab",
  "romm-walkthrough-btn",
  "romm-wizard-btn",
];
/** The canvas of Core's starfield on screen two, drawn by `CoreStars` when Core's own canvas is not in the page. */
export { CORE_STARS_CLASS };

function sel(cls: string | undefined): string | null {
  return cls ? `.${cls.split(" ")[0]}` : null;
}

/**
 * Screen one's measures, from the Clean Gameview theme (shared.css) that Core's
 * restyle of Steam's own game page uses too: an 80px play bar above a 40px
 * footer, the logo at most 120px tall, the art at 60% brightness.
 */
/**
 * The darkening behind the play bar and footer (Core 3.4.15 queue, items 9 and 30: it did not reach the screen's
 * edges). One layer of this page's own, viewport-wide whatever the column's padding (`left: calc(50% - 50vw)`,
 * `width: 100vw`), from `rise` above the play bar down to the screen's bottom edge.
 */
export const HERO_TINT = {
  rise: "30vh",
  gradient: "linear-gradient(180deg, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.55) 60%, rgba(0, 0, 0, 0.72) 100%)",
} as const;

/**
 * The Collector's own Mods tab (`ModsTab`, Core 3.4.23 queue AC4): the count and Browse mods over a hairline, then
 * Option B rows straight on the starfield, a hairline under each, Core's row focus; toggles are Steam's, in Core's pill.
 */
export const MODS_TAB = { hairline: "rgba(255, 255, 255, 0.08)" } as const;

/**
 * Community's Walkthrough & Guides pane when the page draws its own (Core 3.4.24 P0 #6): the measures and colours of
 * Core's pane on Steam's Community tab (CORE_COMMUNITY_CSS, Core 3.4.23 AC3): a faint crimson strip, pills on a 6 %
 * white track, hairline rows.
 */
export const GUIDES = {
  stripFill: "rgba(224, 49, 74, 0.09)",
  stripBorder: "rgba(224, 49, 74, 0.24)",
  kicker: "#EA5A68",
  source: "#9AA4AE",
  pill: "rgba(255, 255, 255, 0.06)",
  hairline: "rgba(255, 255, 255, 0.07)",
} as const;

export const GAME_VIEW = { playbar: 80, footer: 40, logo: 120, brightness: 0.6 } as const;

/**
 * Where Steam's own play bar puts its parts (Core 3.4.24 P1 #11; tour 3.4.23, json/22-game-steam.json against
 * 30-game-rom.json, measured from each bar's top): the action row 16px down, Play's 48px holder 7px into the row and
 * the 42px Play centred in it, so Play's top is 26px under the bar's. The ROM bar centred its row in the 80px above
 * the footer instead and Play sat at the top of its holder: 15px under the bar's top, 11px higher than Steam's.
 * (Capture 22 also had Steam's whole window 29px up and its page scrolled 5px, which made the gap look like 22px the
 * other way; the bars themselves are both 120px tall over the footer.)
 */
export const PLAY_ROW = { topPx: 16 } as const;

/**
 * The play bar's missing-BIOS warning (`BiosWarning`), in Core 3.4.19's game page colours: a gunmetal chip with steel
 * text and a small crimson dot. It sits after the stats and gives way first when the bar is short of room
 * (`flex-shrink` far above the stats'), so Play and the stats never move for it.
 */
export const BIOS_WARNING = { fill: "#23282E", text: "#9AA3AE", accent: "#E0314A", heightPx: 36, dotPx: 6 } as const;

/**
 * The play slot (`PlaySlot`, `utils/playSlot.ts`): every non-Play state of the play button in Core's 126 x 42 Play slot.
 * Gunmetal, white text, Core's crimson fill from the left for progress; the menu part inside the slot behind a 1px
 * divider. Focus on either part is the `#4B545D` plate and the 28 x 3 crimson line inside it, drawn by `::after` so the
 * progress fill cannot cover it, with a 1px gunmetal keyline so it reads over the crimson fill; no ring.
 * Resume (`.romm-play-slot-primary`) is Core's primary instead: flat crimson with the white short line. A running game's
 * stop X (`.romm-play-stop`) is its own square button beside the slot in a row (`.romm-play-group`), the slot's height,
 * 8px away; gunmetal at rest, the grey plate and the crimson short line when focused.
 */
export function playSlotCss(view: string, bar: string, fill: string): string {
  const S = PLAY_SLOT;
  const slot = `${view} .romm-play-slot${PRIMARY_BOOST}`;
  const main = `${slot} > .romm-play-slot-main`;
  const menu = `${slot} > .romm-play-slot-menu`;
  const group = `${view} .romm-play-group${PRIMARY_BOOST}`;
  const stop = `${group} > .romm-play-stop`;
  const focused = (sel: string) => `${sel}:is(.gpfocus, :focus-visible)`;
  return `
${slot} { position: relative !important; display: flex !important; flex-direction: row !important; align-items: stretch !important; flex: 0 0 auto !important; box-sizing: border-box !important; width: ${S.widthPx}px !important; min-width: ${S.widthPx}px !important; max-width: ${S.widthPx}px !important; height: ${S.heightPx}px !important; min-height: ${S.heightPx}px !important; max-height: ${S.heightPx}px !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; border: 0 !important; border-radius: ${S.radiusPx}px !important; background: ${S.fill} !important; color: ${S.text} !important; box-shadow: none !important; outline: none !important; filter: none !important; transform: none !important; animation: none !important; }
${main}, ${menu} { position: relative !important; display: flex !important; align-items: center !important; justify-content: center !important; box-sizing: border-box !important; height: 100% !important; min-height: 0 !important; margin: 0 !important; border: 0 !important; border-radius: 0 !important; background: transparent !important; color: ${S.text} !important; box-shadow: none !important; outline: none !important; filter: none !important; transform: none !important; animation: none !important; }
${main} { flex: 1 1 auto !important; min-width: 0 !important; padding: 0 ${S.padXPx}px !important; gap: ${S.throbberGapPx}px !important; overflow: hidden !important; font-size: ${S.fontPx}px !important; font-weight: ${S.fontWeight} !important; line-height: 20px !important; letter-spacing: 0 !important; white-space: nowrap !important; }
${menu} { flex: 0 0 ${S.menuPx}px !important; width: ${S.menuPx}px !important; min-width: ${S.menuPx}px !important; padding: 0 !important; border-left: ${S.dividerPx}px solid ${S.divider} !important; }
${menu} svg { display: block; width: 12px; height: auto; color: ${S.text}; }
${slot} .romm-play-slot-fill { position: absolute !important; z-index: 0 !important; left: 0 !important; top: 0 !important; bottom: 0 !important; height: auto !important; max-width: 100% !important; background: ${S.progress} !important; transition: width 0.4s ease-out; pointer-events: none !important; }
${slot} .romm-play-slot-label { position: relative !important; z-index: 1 !important; min-width: 0 !important; overflow: hidden !important; text-overflow: clip !important; white-space: nowrap !important; color: ${S.text} !important; background: transparent !important; }
${slot} .romm-play-slot-throbber { position: relative; z-index: 1; display: inline-block; flex: 0 0 auto; box-sizing: border-box; width: ${S.throbberPx}px; height: ${S.throbberPx}px; border: 2px solid rgba(255, 255, 255, 0.25); border-top-color: ${S.text}; border-radius: 50%; animation: romm-spin 0.8s linear infinite !important; }
${focused(main)}, ${focused(menu)} { background: ${fill} !important; background-image: none !important; color: ${S.text} !important; outline: none !important; box-shadow: none !important; }
${focused(main)}::after, ${focused(menu)}::after { content: "" !important; display: block !important; position: absolute !important; z-index: 2 !important; left: 50% !important; bottom: 4px !important; top: auto !important; width: 28px !important; height: 3px !important; margin-left: -14px !important; border-radius: 2px !important; background: ${bar} !important; box-shadow: 0 0 0 1px ${S.fill} !important; opacity: 1 !important; pointer-events: none !important; }
${main}::before, ${menu}::before, ${main}:not(.gpfocus):not(:focus-visible)::after, ${menu}:not(.gpfocus):not(:focus-visible)::after { content: none !important; }
${focused(`${main}.romm-play-slot-primary`)} { background: ${S.progress} !important; }
${focused(`${main}.romm-play-slot-primary`)}::after { background: ${S.text} !important; box-shadow: none !important; }
${group} { display: flex !important; flex-direction: row !important; align-items: center !important; flex: 0 0 auto !important; gap: ${S.stopGapPx}px !important; margin: 0 !important; padding: 0 !important; background: transparent !important; box-shadow: none !important; outline: none !important; }
${stop} { position: relative !important; display: flex !important; align-items: center !important; justify-content: center !important; flex: 0 0 ${S.stopPx}px !important; box-sizing: border-box !important; width: ${S.stopPx}px !important; min-width: ${S.stopPx}px !important; height: ${S.heightPx}px !important; min-height: ${S.heightPx}px !important; max-height: ${S.heightPx}px !important; margin: 0 !important; padding: 0 !important; border: 0 !important; border-radius: ${S.radiusPx}px !important; background: ${S.fill} !important; background-image: none !important; color: ${S.text} !important; box-shadow: none !important; outline: none !important; filter: none !important; transform: none !important; animation: none !important; }
${stop} svg { display: block; width: 12px; height: auto; color: ${S.text}; }
${focused(stop)} { background: ${fill} !important; }
${focused(stop)}::after { content: "" !important; display: block !important; position: absolute !important; z-index: 2 !important; left: 50% !important; bottom: 4px !important; top: auto !important; width: 28px !important; height: 3px !important; margin-left: -14px !important; border-radius: 2px !important; background: ${bar} !important; opacity: 1 !important; pointer-events: none !important; }
${stop}::before, ${stop}:not(.gpfocus):not(:focus-visible)::after { content: none !important; }
`;
}

/** The stylesheet text; class-map rules are left out when a map is missing. */
export function corePageCss(): string {
  const view = `.${GAME_VIEW_CLASS}`;
  const page = `.${CORE_PAGE_CLASS}`;
  const inner = sel(appDetailsClasses?.InnerContainer);
  const h = appDetailsHeaderClasses;
  const bar = `var(--romm-gv-playbar, ${GAME_VIEW.playbar}px)`;
  const foot = `var(--romm-gv-footer, ${GAME_VIEW.footer}px)`;
  const pb = currentPlayBarLayout();
  const ps = currentPageStyle();
  const parity = currentParity();
  // The tab row's offset under the top bar: Core 3.4.19's parity when Core publishes it, else screen two's measures.
  const inset = coreGameView()?.parity?.tabsTopInsetPx ?? ps.topInsetPx;
  const f = currentFocusStyle();
  const row = focusCss("row", f);
  // Core 3.4.15 queue (items 10, 12, 23): compact things (tabs, icon buttons, small buttons) take the short line
  // underneath, inside the box; the long `under` line is no longer used on this page.
  const short = focusCss("short", f);
  const px = (n: number) => `${n}px`;
  const r = {
    panel: px(coreRadii.panel),
    control: px(coreRadii.control),
    tile: px(coreRadii.tile),
    small: px(coreRadii.small),
    track: px(coreRadii.track),
  };
  const lead = Math.max(0, ps.tabRowGapPx - inset);
  const primaries = [".romm-native-play", ".romm-btn-play", ".romm-native-install", ".romm-btn-download-idle"];
  const primaryRest = primaries.map((c) => `${view} ${c}`);
  const primaryFocus = primaries.flatMap((c) => [
    `${view} ${c}.gpfocus`,
    `${view} ${c}:focus`,
    `${view} ${c}:focus-visible`,
  ]);
  const icon = `${view} .romm-core-playbar .romm-native-menu-btn, ${view} .romm-core-playbar .core-favorite-btn`;
  const iconFocus = `${view} .romm-core-playbar .romm-native-menu-btn.gpfocus, ${view} .romm-core-playbar .core-favorite-btn.gpfocus`;
  // Plain buttons only: the plugin's own buttons paint themselves, and so does a button with an inline background.
  const button = `${page} button.DialogButton:not(${OWN_BUTTON_CLASSES.map((c) => `.${c}`).join(", ")}):not([style*="background"])`;
  const rules: string[] = [];
  {
    // Steam's InnerContainer while it holds the game view. Without the class map the mark alone still finds it.
    const on = inner ? `${inner}.${GAME_VIEW_HOST_CLASS}` : `.${GAME_VIEW_HOST_CLASS}`;
    rules.push(`${on} { background: ${core.black} !important; }`);
    const header: [string | undefined, string][] = [
      [h?.TopCapsule, `height: calc(100vh - ${bar} - ${foot}) !important;`],
      [h?.HeaderBackgroundImage, "height: 100vh !important;"],
      [
        h?.ImgSrc,
        `object-fit: cover !important; object-position: center !important; filter: brightness(${GAME_VIEW.brightness}) !important;`,
      ],
      [h?.TopGradient, "background: transparent !important;"],
      [
        h?.BoxSizer,
        `top: calc(100vh - ${GAME_VIEW.logo}px * 1.3 - ${bar} - ${foot}) !important; max-height: ${GAME_VIEW.logo}px !important; z-index: 2 !important;`,
      ],
      // Steam's second copy of the art (blurred, mirrored, twice the size) is not dimmed and showed past the hero's
      // edges and under the footer (Core 3.4.15 queue, items 9 and 30). Core hides it on Steam's page; so does this.
      [(h as Record<string, string> | undefined)?.ImgBlurBackdrop, "display: none !important; opacity: 0 !important;"],
    ];
    for (const [cls, body] of header) {
      const s = sel(cls);
      if (s) rules.push(`${on} ${s} { ${body} }`);
    }
  }
  rules.push(`
${view} { position: relative; color: ${core.steel}; padding: 0; box-sizing: border-box; background: linear-gradient(180deg, transparent calc(${bar} + ${foot}), ${core.black} calc(${bar} + ${foot})); }
${view}::before { content: ""; position: absolute; z-index: 0; pointer-events: none; left: calc(50% - 50vw); width: 100vw; top: calc(-1 * ${HERO_TINT.rise}); height: calc(${HERO_TINT.rise} + ${bar} + ${foot}); background: ${HERO_TINT.gradient}; }
${view} > .romm-core-playbar, ${view} .romm-core-playbar { position: relative; z-index: 1; }
${page} { position: relative; isolation: isolate; background-color: ${core.black}; height: calc(100vh + ${px(lead)}); box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; }
:where(${page}) .gpfocus { ${row}; }
${page} > .romm-core-holder { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
${page} .romm-core-holder > * { flex: 0 0 auto; }
${page} > .${CORE_STARS_CLASS} { display: block; position: absolute; inset: 0; width: 100%; height: 100%; z-index: -1; pointer-events: none; }
${page} > canvas[data-core-ui-stars][data-core-ui-live] ~ .${CORE_STARS_CLASS} { display: none; }
${view} .romm-core-playbar { height: calc(${bar} + ${foot}) !important; margin: 0 !important; padding: ${px(PLAY_ROW.topPx)} 2.8vw ${foot} !important; box-sizing: border-box; display: flex; align-items: flex-start; background: transparent !important; backdrop-filter: none !important; border-radius: 0 !important; }
${view} .romm-core-playbar :is(.romm-native-play, .romm-btn-play, .romm-native-install, .romm-btn-download-idle, .romm-play-slot, .romm-play-group) { align-self: center !important; }
${view} :is(.romm-native-play, .romm-btn-play) { box-shadow: none !important; outline: none !important; }
${primaryButtonCss(primaryRest, primaryFocus, { restFill: PLAY_SLOT.fill, restText: core.white })}
${view} .romm-native-play svg { width: ${px(ps.playGlyphPx)}; height: ${px(ps.playGlyphPx)}; }
${view} :is(.romm-native-play, .romm-native-install) { display: flex !important; flex-direction: row !important; align-items: center !important; justify-content: center !important; gap: 12px !important; box-sizing: border-box; }
${view} :is(.romm-native-play, .romm-native-install) > * { flex: 0 0 auto !important; width: auto !important; min-width: 0 !important; margin: 0 !important; position: static !important; }
${view} :is(.romm-native-play, .romm-native-install) > div { text-align: left !important; white-space: nowrap; }
${view} .romm-core-playbar .romm-stats { flex: 0 1 auto; min-width: 0; margin: 0 ${px(ps.statsGapPx)} 0 28px; display: flex; align-items: center; gap: ${px(ps.statsGapPx)}; overflow: hidden; white-space: nowrap; }
${view} .romm-core-playbar .romm-stat { display: flex; flex-direction: column; justify-content: center; min-width: 0; }
${view} .romm-core-playbar .romm-stat-label { font-size: ${px(ps.statLabelPx)}; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; line-height: 22px; color: ${ps.statLabelColor}; }
${view} .romm-core-playbar .romm-stat-value { font-size: ${px(ps.statValuePx)}; font-weight: ${ps.statValueWeight}; line-height: 20px; color: ${ps.statValueColor}; display: inline-flex; align-items: center; gap: 6px; overflow: hidden; text-overflow: ellipsis; }
${view} .romm-core-playbar .romm-stat-icon { display: inline-flex; flex: 0 0 auto; color: ${ps.statValueColor}; }
${view} .romm-core-playbar .romm-bios-warning { flex: 0 1000 auto !important; min-width: 0 !important; width: auto !important; height: ${px(BIOS_WARNING.heightPx)} !important; margin: 0 !important; padding: 0 14px !important; display: inline-flex !important; align-items: center; gap: 8px; overflow: hidden; white-space: nowrap; background: ${BIOS_WARNING.fill} !important; background-image: none !important; color: ${BIOS_WARNING.text} !important; border: 0 !important; border-radius: ${r.control} !important; box-shadow: none !important; outline: none !important; font-size: 16px !important; font-weight: 500 !important; line-height: 20px; }
${view} .romm-core-playbar .romm-bios-warning-dot { flex: 0 0 auto; width: ${px(BIOS_WARNING.dotPx)}; height: ${px(BIOS_WARNING.dotPx)}; border-radius: 50%; background: ${BIOS_WARNING.accent}; }
${view} .romm-core-playbar .romm-bios-warning-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
${view} .romm-core-playbar .romm-bios-warning:is(.gpfocus, :focus-visible) { ${short}; }
${view} .romm-core-playbar .romm-core-icons { display: flex !important; align-items: center; gap: ${px(Math.max(0, ps.iconGapPx - 10))}; flex: 0 0 auto; ${pb.iconsAtEnd ? "margin-left: auto !important;" : ""} }
${view} .romm-core-playbar .romm-core-icons > * { margin-left: 10px; }
${view} .romm-core-playbar .romm-core-icons > :empty { display: none; }
${icon} { width: 48px !important; height: 48px !important; min-width: 48px !important; padding: 0 !important; display: flex !important; align-items: center; justify-content: center; background: transparent !important; color: ${core.steel} !important; border: 0 !important; border-radius: ${r.control} !important; box-shadow: none !important; outline: none !important; }
${iconFocus} { ${short}; }
${view} .romm-core-playbar .romm-disc-btn { height: 48px !important; min-width: 48px !important; padding: 0 12px !important; gap: 6px !important; margin-left: 10px; background: transparent !important; color: ${core.steel} !important; border: 0 !important; border-radius: ${r.control} !important; box-shadow: none !important; outline: none !important; filter: none !important; }
${view} .romm-core-playbar .romm-disc-btn:hover { background: transparent !important; filter: none !important; }
${view} .romm-core-playbar .romm-disc-btn.gpfocus { ${short}; border-color: transparent !important; }
${view} .romm-core-below { padding: ${px(lead)} 2.8vw 0; }
${view} .romm-tab-bar { position: relative; display: flex; justify-content: center; align-items: center; gap: ${px(ps.tabGapPx)}; height: ${px(ps.tabRowHeightPx + inset)}; box-sizing: border-box; margin: 0; padding: ${px(inset)} 0 0 !important; background: transparent; border: 0 !important; }
${view} .romm-tab-content { padding: ${px(ps.contentTopPx)} 0 0 !important; background: transparent !important; }
${page} .romm-core-holder > .romm-tab-content { flex: 1 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; padding-bottom: calc(${foot} + 48px) !important; }
${page} .romm-tab-content::-webkit-scrollbar { display: none; }
${view} .romm-tab { position: relative; background: transparent !important; border: none !important; border-radius: ${r.control} !important; padding: 0 ${px(ps.tabPadXPx)} !important; height: ${px(ps.tabHeightPx)} !important; min-width: 0 !important; width: auto !important; box-shadow: none !important; outline: none !important; font-size: ${px(ps.tabFontPx)} !important; font-weight: ${ps.tabWeight} !important; letter-spacing: ${ps.tabLetterSpacingPx}px !important; text-transform: uppercase !important; line-height: 24px !important; white-space: nowrap; color: ${core.steel} !important; }
${view} .romm-tab-label { position: static; display: inline-flex; align-items: center; line-height: 24px; }
${view} .romm-tab-label::after { content: ""; position: absolute; left: 50%; bottom: ${px(f.under.bottomPx)}; width: ${px(ps.markerWidthPx)}; height: ${px(ps.markerHeightPx)}; margin-left: ${px(-ps.markerWidthPx / 2)}; background: ${core.steel}; opacity: 0; pointer-events: none; }
${view} .romm-tab.romm-tab-active { color: ${core.white} !important; }
${view} .romm-tab.gpfocus { ${short}; background-image: none !important; }
${view} .romm-tab.gpfocus .romm-tab-label::after, ${view} .romm-tab.romm-tab-active .romm-tab-label::after { opacity: 1; background: ${f.bar}; border-radius: 2px; }
${view} .romm-core-section + .romm-core-section, ${view} .romm-core-section + .romm-core-cards, ${view} .romm-core-cards + .romm-core-section { margin-top: ${px(ps.sectionGapPx)}; }
${view} .romm-core-heading { min-height: 32px; margin: 0 0 8px; font-size: ${px(parity.headingPx)}; font-weight: ${parity.headingWeight}; line-height: 32px; color: ${parity.headingColor}; text-transform: none; letter-spacing: 0; }
${view} .romm-core-panel { background: transparent; border-radius: ${r.panel}; padding: 8px 0; color: ${core.steel}; font-size: 16px; }
${view} .romm-core-panel-strip { background: transparent; border-radius: 0; margin: 0 0 12px; padding: 0; display: flex; align-items: center; gap: 20px; }
${view} .romm-core-label { font-size: ${px(parity.kickerPx)}; font-weight: ${parity.kickerWeight}; letter-spacing: ${px(parity.kickerLetterSpacingPx)}; text-transform: uppercase; color: ${parity.kickerColor}; }
${view} .romm-core-empty { color: ${core.hint}; font-size: 16px; font-style: normal; }
${view} .romm-core-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 20px; margin-bottom: 0; }
${view} .romm-core-card-slot:empty, ${view} .romm-ext-card:empty { display: none; }
${view} .romm-core-card { display: flex !important; flex-direction: column; justify-content: flex-start !important; align-items: stretch !important; width: 100% !important; min-height: 150px; box-sizing: border-box; padding: 20px 22px !important; background: transparent !important; border-radius: ${r.panel} !important; text-align: left !important; color: ${core.steel} !important; min-width: 0 !important; outline: none !important; box-shadow: none !important; }
${view} .romm-core-card.gpfocus { ${row}; }
${view} .romm-core-card-title { font-size: 12px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; line-height: 22px; color: ${core.hint}; }
${view} .romm-core-card-value { font-size: 18px; font-weight: 500; color: ${core.white}; margin-top: 12px; }
${view} .romm-core-card-note { font-size: 16px; color: ${core.hint}; margin-top: 8px; }
${view} .romm-ext-card { background: transparent; border-radius: ${r.panel}; padding: 4px; }
${view} .romm-core-hltb-info { width: min(440px, 100%); }
${view} .romm-core-media img { max-width: 240px; border-radius: ${r.tile}; display: block; margin-bottom: 16px; }
${view} .romm-feed-row { display: flex; align-items: baseline; gap: 16px; padding: 10px 0; }
${view} .romm-feed-row + .romm-feed-row { border-top: 1px solid ${core.gunmetalRaised}; }
${view} .romm-feed-row .romm-core-label { flex: 0 0 140px; }
${view} .romm-feed-text { font-size: 16px; color: ${core.steel}; min-width: 0; }
${view} .romm-panel-section { display: block !important; width: 100% !important; box-sizing: border-box; background: transparent !important; padding: 16px 20px !important; border: 0 !important; border-radius: ${r.panel} !important; box-shadow: none !important; outline: none !important; color: ${core.steel} !important; }
${view} .romm-panel-section.gpfocus { ${row}; }
${view} .romm-panel-section + .romm-panel-section, ${view} .romm-tab-content > * + .romm-panel-section, ${view} .romm-game-info + *, ${view} .romm-tab-content > * + .romm-core-section, ${view} .romm-tab-content > * + .romm-core-hltb-info { margin-top: ${px(ps.sectionGapPx)} !important; }
${view} .romm-panel-section-title, ${view} .romm-cheevo-section-title { font-size: 12px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; color: ${core.hint}; line-height: 22px; }
${view} .romm-panel-rom-name { font-size: 18px; font-weight: 500; color: ${core.white}; }
${view} .romm-panel-summary { font-size: 16px; line-height: 1.5; color: ${core.steel}; margin: 0; }
${view} .romm-panel-info-row { padding: 4px 0; }
${view} .romm-panel-label { font-size: 16px; color: ${core.hint}; min-width: 200px; }
${view} .romm-panel-value { font-size: 16px; color: ${core.steel}; }
${view} .romm-panel-tag { font-size: 12px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; border-radius: ${r.small}; background: ${core.gunmetalRaised}; color: ${core.steel}; border: 0; }
${view} .romm-panel-muted { font-size: 16px; color: ${core.hint}; font-style: normal; }
${view} .romm-cheevo-row { border-radius: ${r.control} !important; }
${view} .romm-cheevo-badge-img, ${view} .romm-cheevo-points, ${view} .romm-cheevo-date, ${view} .romm-cheevo-hc-badge, ${view} .romm-slot-badge, ${view} .romm-cheevo-icon img { border-radius: ${r.small} !important; }
${view} .romm-cheevo-progress-bar, ${view} .romm-cheevo-progress-fill { border-radius: ${r.track} !important; }
${view} .romm-slot-panel { border-radius: ${r.panel} !important; overflow: hidden; }
${view} .romm-slot-header { border-radius: 0 !important; }
${view} .romm-cheevo-row { background: transparent; }
${view} .romm-cheevo-title { font-size: 16px; font-weight: 500; color: ${core.white}; }
${view} .romm-cheevo-desc { font-size: 16px; color: ${core.hint}; }
${view} .romm-cheevo-rarity, ${view} .romm-cheevo-date, ${view} .romm-cheevo-points, ${view} .romm-cheevo-summary-sub { font-size: 12px; color: ${core.hint}; }
${view} .romm-cheevo-summary-text { font-size: 16px; font-weight: 500; color: ${core.steel}; }
${view} .romm-cheevo-progress-bar { height: 8px; margin: 0; flex: 1 1 auto; min-width: 120px; overflow: hidden; background: ${core.gunmetalRaised}; }
${view} .romm-cheevo-progress-fill { height: 100%; background: ${f.bar}; }
${view} .romm-cheevo-latest-row { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-bottom: 8px; }
${view} .romm-cheevo-latest-row > .romm-cheevo-latest { flex: 0 1 560px; min-width: 0; }
${view} .romm-community-guides { display: flex; flex-direction: column; gap: 14px; padding: 6px 0 28px; background: transparent; }
${view} .romm-walkthrough-strip { display: flex; align-items: center; gap: 18px; padding: 14px 16px 14px 18px; border-radius: 6px; background: ${GUIDES.stripFill}; border: 1px solid ${GUIDES.stripBorder}; }
${view} .romm-walkthrough-text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
${view} .romm-walkthrough-kicker { font-size: 11px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: ${GUIDES.kicker}; }
${view} .romm-walkthrough-name { font-size: 18px; font-weight: 700; color: ${core.white}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${view} .romm-walkthrough-note { font-size: 13px; color: ${GUIDES.source}; }
${view} .romm-walkthrough-btn { flex: 0 0 auto !important; width: auto !important; min-width: 190px !important; height: 42px !important; min-height: 42px !important; padding: 0 18px !important; border-radius: 4px !important; border: 0 !important; font-size: 16px !important; font-weight: 500 !important; }
${primaryButtonCss([`${view} .romm-walkthrough-btn`], [`${view} .romm-walkthrough-btn.gpfocus`, `${view} .romm-walkthrough-btn:focus-visible`], { restFill: PLAY_SLOT.fill, restText: core.white })}
${view} .romm-guide-filters { display: flex; flex-wrap: wrap; gap: 8px; }
${view} .romm-guide-pill { position: relative; flex: 0 0 auto !important; width: auto !important; min-width: 0 !important; height: 34px !important; min-height: 34px !important; padding: 0 16px !important; border-radius: 999px !important; border: 0 !important; background: ${GUIDES.pill} !important; background-image: none !important; color: ${core.steel} !important; font-size: 14px !important; font-weight: 600 !important; line-height: 34px !important; box-shadow: none !important; outline: none !important; }
${view} .romm-guide-pill[data-pressed="true"] { ${focusCss("short", f, { fill: GUIDES.pill, text: core.white })}; }
${view} .romm-guide-pill:is(.gpfocus, :focus-visible) { ${short}; }
${view} .romm-guide-rows { display: flex; flex-direction: column; }
${view} .romm-guide-row { width: 100% !important; min-width: 0 !important; height: auto !important; min-height: 52px !important; padding: 10px 16px 10px 18px !important; display: flex !important; align-items: center; justify-content: space-between; gap: 16px; border-radius: ${r.control} !important; border: 0 !important; border-bottom: 1px solid ${GUIDES.hairline} !important; background: transparent !important; background-image: none !important; box-shadow: none !important; outline: none !important; text-align: left; color: ${core.white} !important; font-size: 16px !important; font-weight: 500 !important; }
${view} .romm-guide-row .romm-guide-source { font-size: 13px; font-weight: 400; color: ${GUIDES.source}; white-space: nowrap; }
${view} .romm-guide-row:is(.gpfocus, :focus-visible) { ${row}; border-bottom-color: transparent !important; }
${view} .romm-cloud-row { display: flex !important; align-items: baseline; gap: 20px; width: 100% !important; min-width: 0 !important; box-sizing: border-box; padding: 12px 20px !important; background: transparent !important; border: 0 !important; border-radius: ${r.control} !important; text-align: left !important; font-size: 16px !important; color: ${core.steel} !important; box-shadow: none !important; outline: none !important; }
${view} .romm-cloud-row.gpfocus { ${row}; }
${view} .romm-cloud-label { color: ${core.white}; font-weight: 500; }
${view} .romm-cloud-details { margin-left: auto; color: ${core.hint}; }
${view} .romm-gi-top { display: flex; gap: 20px; align-items: flex-start; text-align: left; }
${view} .romm-gi-cover { width: 180px; flex: 0 0 180px; display: block; border-radius: ${r.tile}; }
${view} .romm-gi-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
${view} .romm-gi-facts { display: flex; flex-direction: column; gap: 4px; }
${view} .romm-gi-fact .romm-panel-label { min-width: 0; }
${view} .romm-gi-fact .romm-panel-value { color: ${core.white}; }
${view} .romm-gi-features { flex: 0 0 auto; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; font-size: 16px; color: ${core.steel}; }
${view} .romm-gi-feature { display: flex; align-items: center; gap: 10px; line-height: 20px; }
${view} .romm-gi-feature-icon { flex: 0 0 20px; width: 20px; height: 20px; display: block; color: ${tint(core.platinum, 0.7)}; }
${view} .romm-gi-buttons { display: flex; flex-wrap: wrap; gap: 8px; margin-top: ${px(ps.sectionGapPx)}; margin-bottom: 12px; }
${view} .romm-gi-buttons .DialogButton { width: auto !important; min-width: 0 !important; padding: 0 20px !important; height: 40px; }
${view} .romm-post-game-day { font-size: 16px; font-weight: 500; color: ${core.white}; margin-bottom: 8px; }
${view} .romm-cheevo-latest { background: transparent; border-radius: ${r.panel}; padding: 8px 0; }
${view} .romm-cheevo-latest .romm-cheevo-row { background: transparent; }
${view} .romm-cheevo-icons { display: flex; flex-wrap: wrap; gap: 8px; }
${view} .romm-cheevo-icon img { width: 52px; height: 52px; display: block; }
${view} .romm-cheevo-icon { border-radius: ${r.small} !important; }
${view} .romm-cheevo-icon.gpfocus { ${focusCss("tile", f)}; }
${view} .romm-slot-panel { border: 0 !important; background: transparent; }
${view} .romm-slot-header { background: transparent !important; }
${view} .romm-slot-badge { background: ${core.black} !important; color: ${core.steel} !important; font-size: 12px; font-weight: 700; letter-spacing: 0.5px; }
${view} .romm-slot-badge-active { background: ${core.platinum} !important; color: ${core.black} !important; box-shadow: none; }
${page} > .romm-core-scrim { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: -2; pointer-events: none; background: ${ps.scrim}; }
${view} .romm-saves-panel :is(div, span, button) { font-size: 16px !important; line-height: 1.4; }
${view} .romm-saves-panel :is(.romm-panel-section-title, .romm-core-label, .romm-slot-badge, .romm-cheevo-section-title) { font-size: 12px !important; }
${view} .romm-saves-panel .romm-panel-muted { color: ${core.hint} !important; }
${view} .romm-wizard-btn { background: ${core.gunmetalRaised} !important; color: ${core.steel} !important; border: 0 !important; border-radius: ${r.control} !important; outline: none !important; box-shadow: none !important; padding: 8px 20px !important; font-weight: 500 !important; }
${view} .romm-wizard-btn-primary { color: ${core.white} !important; }
${view} .romm-wizard-btn:is(.gpfocus, :focus, :focus-visible, :hover) { ${short}; }
${view} .romm-ext-card :is(div, span) { white-space: normal !important; text-overflow: clip !important; overflow-wrap: anywhere; }
${view} .romm-mods-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 48px; margin: 0 0 ${px(ps.sectionGapPx)}; padding: 0 0 12px; border-bottom: 1px solid ${MODS_TAB.hairline}; }
${view} .romm-mods-count { font-size: 18px; font-weight: 500; line-height: 32px; color: ${core.white}; font-variant-numeric: tabular-nums; }
${view} .romm-mods-btn { flex: 0 0 auto !important; width: auto !important; min-width: 0 !important; height: 40px !important; padding: 0 20px !important; background: ${core.gunmetalRaised} !important; background-image: none !important; color: ${core.steel} !important; border: 0 !important; border-radius: ${r.control} !important; box-shadow: none !important; outline: none !important; font-size: 16px !important; font-weight: 500 !important; }
${view} .romm-mods-btn:is(.gpfocus, :focus-visible) { ${short}; }
${view} .romm-mods-section + .romm-mods-section { margin-top: ${px(ps.sectionGapPx)}; }
${view} .romm-mods-row { display: flex !important; align-items: center; justify-content: space-between; gap: 20px; box-sizing: border-box; width: 100%; min-height: 48px; padding: 10px 20px !important; background: transparent !important; border: 0 !important; border-bottom: 1px solid ${MODS_TAB.hairline} !important; border-radius: ${r.control} !important; box-shadow: none !important; outline: none !important; color: ${core.steel}; }
${view} .romm-mods-row.gpfocus { ${row}; }
${view} .romm-mods-row-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; font-weight: 500; color: ${core.white}; }
${view} .romm-mods-row-meta { flex: 0 0 auto; font-size: 14px; color: ${core.hint}; font-variant-numeric: tabular-nums; }
${view} .romm-mods-toggle { border-bottom: 1px solid ${MODS_TAB.hairline}; }
${playSlotCss(view, f.bar, f.fill)}
${button} { background: ${core.gunmetalRaised} !important; color: ${core.steel} !important; border: 0 !important; border-radius: ${r.control} !important; box-shadow: none !important; font-size: 16px !important; font-weight: 500 !important; }
${button}.gpfocus, ${button}:focus-visible { ${short}; }
`);
  return rules.join("\n");
}

/**
 * The plugin's other sheets in Steam's document (`styleInjector.ts`, `nativeLook.tsx`). Each is put in again by its
 * owner when it is next needed, so a copy an older version left behind can simply be taken out.
 */
export const PLUGIN_STYLE_IDS = [
  "romm-hide-native-play",
  "romm-focus-styles",
  "romm-info-items-styles",
  "romm-game-info-panel-styles",
  "romm-gear-btn-styles",
  "romm-tabs-styles",
  "romm-achievements-styles",
  "romm-native-look-styles",
] as const;

/** Built so this file does not match `noRelationalSelectors.test.ts` itself. */
const RELATIONAL_SELECTOR = ":" + "has(";

/**
 * At plugin load (Core 3.4.26 AM3): Steam's document outlives a plugin update, so the previous version's sheets stay in
 * it. The Core page sheet used to be refreshed only when the first ROM page opened, so 0.34.10's relational (`has`) rules stayed
 * live on every page until then (tour 3.4.25: hasRule on every capture before the first ROM page). Now its text is
 * replaced as soon as the plugin loads, a second copy of it is removed, and any of the plugin's other sheets an older
 * version left with a relational rule in it is taken out. Never throws: a document or class map that is not ready yet
 * leaves the refresh to the ROM page, as before.
 */
export function refreshCorePageStylesAtLoad(): void {
  try {
    const doc = findSP()?.document;
    if (!doc) return;
    const copies = [...doc.querySelectorAll(`style[id="${CORE_PAGE_STYLE_ID}"]`)];
    for (const extra of copies.slice(1)) extra.remove();
    for (const id of PLUGIN_STYLE_IDS) {
      for (const sheet of [...doc.querySelectorAll(`style[id="${id}"]`)]) {
        if (sheet.textContent.includes(RELATIONAL_SELECTOR)) sheet.remove();
      }
    }
    ensureCorePageStyles();
  } catch {
    // The ROM page refreshes the sheet when it opens.
  }
}

/** Put the stylesheet in Steam's document once; later calls only refresh its text. */
export function ensureCorePageStyles(): void {
  const doc = findSP()?.document;
  if (!doc) return;
  let style = doc.getElementById(CORE_PAGE_STYLE_ID);
  if (!style) {
    style = doc.createElement("style");
    style.id = CORE_PAGE_STYLE_ID;
    doc.head.appendChild(style);
  }
  const css = corePageCss();
  if (style.textContent !== css) style.textContent = css;
}
