/**
 * The Core design for a ROM game page: one stylesheet, injected once into
 * Steam's Big Picture document while a ROM page is open.
 *
 * The layout is Clean Gameview's: screen one is the hero art filling the view
 * (cover, dimmed), the logo locked bottom-left and a transparent play bar above
 * the footer; screen two, one scroll down, is the black Core page. Everything is
 * scoped under `.romm-game-view` (the wrapper the game detail patch puts in place
 * of Steam's overview panel) or reaches Steam's header through
 * `InnerContainer:has(> .romm-game-view)`, so a Steam game page is never touched. The play bar keeps
 * Steam's own play-section classes, so a rule Core UI writes for Steam's play bar
 * reaches both pages.
 *
 * Black means starfield (Core UI's design rule). Screen two, `.romm-core-page`, is
 * the host Core UI knows (CORE-UI.md, "Hosts from other plugins"): it must keep a
 * painted, non-transparent background, which is how Core tells the plugin still
 * draws it, and it holds no art, so the stars never reach the hero. When Core UI
 * has put its canvas in (`data-core-ui-host="1"`) its animated field shows; while
 * Core UI is on without that, a still field is painted here; without Core UI the
 * page is plain black.
 *
 * Screen two follows Steam's own game page under Core, measured from the TV
 * (`currentPageStyle`, Core's published values when present): the tab row 48px
 * under the play bar, screen two one view tall with the tab content in a
 * scroller of its own (as Steam's: see rom-game-page.md), Steam's
 * tab lettering, Core's "middle ground" corners (`coreRadii`: panels and cards
 * 8px, buttons, rows and tabs 9px, covers 10px; the play bar stays square),
 * three text sizes (12px labels, 16px text, 18px headings) and one secondary grey.
 */

import { core, coreRadii, tint } from "../theme/coreTokens";
import { appDetailsClasses, appDetailsHeaderClasses, findSP } from "./deckyUiInternals";
import { currentPageStyle, currentPlayBarLayout } from "./coreGameView";

export const CORE_PAGE_STYLE_ID = "romm-core-page-styles";
/** The wrapper in place of Steam's overview panel: screen one's play bar, then screen two. */
export const GAME_VIEW_CLASS = "romm-game-view";
/** Screen two: the black page Core UI takes as a Starfield host ("collector-rom-page", CORE-UI.md). */
export const CORE_PAGE_CLASS = "romm-core-page";

/** A seeded field of faint stars: none brighter than Core UI's 24% ceiling. */
export function starfieldSvg(seed = 7, count = 36, width = 640, height = 400): string {
  let x = seed;
  const next = () => {
    x = (x * 16807) % 2147483647;
    return x / 2147483647;
  };
  let dots = "";
  for (let i = 0; i < count; i++) {
    const r = (0.6 + next() * 1.6).toFixed(1);
    const a = (0.08 + next() * 0.16).toFixed(2);
    dots += `<circle cx='${Math.round(next() * width)}' cy='${Math.round(next() * height)}' r='${r}' fill='%23fff' fill-opacity='${a}'/>`;
  }
  return `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'>${dots}</svg>")`;
}

function sel(cls: string | undefined): string | null {
  return cls ? `.${cls.split(" ")[0]}` : null;
}

/**
 * Screen one's measures, from the Clean Gameview theme (shared.css) that Core's
 * restyle of Steam's own game page uses too: an 80px play bar above a 40px
 * footer, the logo at most 120px tall, the art at 60% brightness.
 */
export const GAME_VIEW = { playbar: 80, footer: 40, logo: 120, brightness: 0.6 } as const;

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
  const px = (n: number) => `${n}px`;
  const r = {
    panel: px(coreRadii.panel),
    control: px(coreRadii.control),
    tile: px(coreRadii.tile),
    small: px(coreRadii.small),
    track: px(coreRadii.track),
  };
  const lead = Math.max(0, ps.tabRowGapPx - ps.topInsetPx);
  const play = `${view} .romm-native-play, ${view} .romm-btn-play`;
  const playFocus = [".romm-native-play", ".romm-btn-play"]
    .flatMap((c) => [`${view} ${c}.gpfocus`, `${view} ${c}:focus`, `${view} ${c}:focus-visible`])
    .join(", ");
  const icon = `${view} .romm-core-playbar .romm-native-menu-btn, ${view} .romm-core-playbar .core-favorite-btn`;
  const iconFocus = `${view} .romm-core-playbar .romm-native-menu-btn.gpfocus, ${view} .romm-core-playbar .core-favorite-btn.gpfocus`;
  // Plain buttons only: rows, sections and buttons that paint their own state carry an inline background.
  const button = `${page} button.DialogButton:not([class*="romm-"]):not([style*="background"])`;
  const rules: string[] = [];
  if (inner) {
    const on = `${inner}:has(> ${view})`;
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
        `top: calc(100vh - ${GAME_VIEW.logo}px * 1.3 - ${bar} - ${foot}) !important; max-height: ${GAME_VIEW.logo}px !important;`,
      ],
    ];
    for (const [cls, body] of header) {
      const s = sel(cls);
      if (s) rules.push(`${on} ${s} { ${body} }`);
    }
  }
  rules.push(`
${view} { position: relative; color: ${core.steel}; padding: 0; box-sizing: border-box; background: linear-gradient(180deg, transparent calc(${bar} + ${foot}), ${core.black} calc(${bar} + ${foot})); }
${page} { position: relative; isolation: isolate; background-color: ${core.black}; height: calc(100vh + ${px(lead)}); box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; }
${page} > .romm-core-holder { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
${page} .romm-core-holder > * { flex: 0 0 auto; }
${page} > .romm-core-stars { display: none; position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: -1; pointer-events: none; background-image: ${starfieldSvg()}; background-repeat: repeat; }
html[data-core-ui] ${page}:not([data-core-ui-host="1"]) > .romm-core-stars { display: block; }
${view} .romm-core-playbar { height: calc(${bar} + ${foot}) !important; margin: 0 !important; padding: 0 2.8vw ${foot} !important; box-sizing: border-box; display: flex; align-items: center; background: transparent !important; backdrop-filter: none !important; border-radius: 0 !important; }
${play} { background: ${core.crimson} !important; color: ${core.white} !important; border-radius: ${r.control} !important; width: auto !important; min-width: ${pb.playMinWidth} !important; max-width: ${pb.playMaxWidth} !important; height: ${pb.playHeight} !important; box-shadow: none !important; outline: none !important; transition: transform 120ms ease-out; }
${view} .romm-native-play svg { width: ${px(ps.playGlyphPx)}; height: ${px(ps.playGlyphPx)}; }
${playFocus} { box-shadow: none !important; outline: none !important; filter: none !important; transform: translateY(-2px); }
${view} .romm-core-playbar .romm-stats { flex: 0 1 auto; min-width: 0; margin: 0 ${px(ps.statsGapPx)} 0 28px; display: flex; align-items: center; gap: ${px(ps.statsGapPx)}; overflow: hidden; white-space: nowrap; }
${view} .romm-core-playbar .romm-stat { display: flex; flex-direction: column; justify-content: center; min-width: 0; }
${view} .romm-core-playbar .romm-stat-label { font-size: ${px(ps.statLabelPx)}; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; line-height: 22px; color: ${ps.statLabelColor}; }
${view} .romm-core-playbar .romm-stat-value { font-size: ${px(ps.statValuePx)}; font-weight: ${ps.statValueWeight}; line-height: 20px; color: ${ps.statValueColor}; display: inline-flex; align-items: center; gap: 6px; overflow: hidden; text-overflow: ellipsis; }
${view} .romm-core-playbar .romm-core-icons { display: flex !important; align-items: center; gap: ${px(Math.max(0, ps.iconGapPx - 10))}; flex: 0 0 auto; ${pb.iconsAtEnd ? "margin-left: auto !important;" : ""} }
${view} .romm-core-playbar .romm-core-icons > * { margin-left: 10px; }
${view} .romm-core-playbar .romm-core-icons > :empty { display: none; }
${icon} { width: 48px !important; height: 48px !important; min-width: 48px !important; padding: 0 !important; display: flex !important; align-items: center; justify-content: center; background: transparent !important; color: ${core.steel} !important; border: 0 !important; border-radius: ${r.control} !important; box-shadow: none !important; outline: none !important; transition: transform 120ms ease-out; }
${iconFocus} { background: ${core.gunmetal} !important; color: ${core.white} !important; outline: none !important; box-shadow: none !important; transform: translateY(-2px); }
${view} .romm-core-below { padding: ${px(lead)} 2.8vw 0; }
${view} .romm-tab-bar { position: relative; display: flex; justify-content: center; align-items: center; gap: ${px(ps.tabGapPx)}; height: ${px(ps.tabRowHeightPx + ps.topInsetPx)}; box-sizing: border-box; margin: 0; padding: ${px(ps.topInsetPx)} 0 0 !important; background: transparent !important; border: 0 !important; }
${view} .romm-tab-content { padding: ${px(ps.contentTopPx)} 0 0 !important; background: transparent !important; }
${page} .romm-core-holder > .romm-tab-content { flex: 1 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; padding-bottom: calc(${foot} + 48px) !important; }
${page} .romm-tab-content::-webkit-scrollbar { display: none; }
${view} .romm-tab { position: relative; background: transparent !important; border: none !important; border-radius: ${r.control} !important; padding: 0 ${px(ps.tabPadXPx)} !important; height: ${px(ps.tabHeightPx)} !important; min-width: 0 !important; width: auto !important; box-shadow: none !important; outline: none !important; font-size: ${px(ps.tabFontPx)} !important; font-weight: ${ps.tabWeight} !important; letter-spacing: ${ps.tabLetterSpacingPx}px !important; text-transform: uppercase !important; line-height: 24px !important; white-space: nowrap; color: ${core.steel} !important; }
${view} .romm-tab-label { position: relative; display: inline-flex; align-items: center; line-height: 24px; }
${view} .romm-tab-label::after { content: ""; position: absolute; left: 50%; bottom: -8px; width: ${px(ps.markerWidthPx)}; height: ${px(ps.markerHeightPx)}; margin-left: ${px(-ps.markerWidthPx / 2)}; background: ${core.steel}; opacity: 0; pointer-events: none; }
${view} .romm-tab.gpfocus { background: ${core.gunmetal} !important; color: ${core.white} !important; }
${view} .romm-tab.gpfocus .romm-tab-label::after { opacity: 1; }
${view} .romm-tab.romm-tab-active .romm-tab-label::after { opacity: 1; background: ${core.crimson}; }
${view} .romm-core-section + .romm-core-section, ${view} .romm-core-section + .romm-core-cards, ${view} .romm-core-cards + .romm-core-section { margin-top: ${px(ps.sectionGapPx)}; }
${view} .romm-core-heading { height: 32px; margin: 0; font-size: ${px(ps.headingPx)}; font-weight: ${ps.headingWeight}; line-height: 22px; color: ${core.white}; text-transform: none; letter-spacing: 0; }
${view} .romm-core-panel { background: ${core.gunmetal}; border-radius: ${r.panel}; padding: 16px 20px; color: ${core.steel}; font-size: 16px; }
${view} .romm-core-panel-strip { background: ${core.gunmetalRaised}; border-radius: ${r.panel} ${r.panel} 0 0; margin: -16px -20px 16px; padding: 10px 20px; display: flex; align-items: center; gap: 20px; }
${view} .romm-core-label { font-size: 12px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; color: ${core.hint}; }
${view} .romm-core-empty { color: ${core.hint}; font-size: 16px; font-style: normal; }
${view} .romm-core-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 20px; margin-bottom: 0; }
${view} .romm-core-card-slot:empty, ${view} .romm-ext-card:empty, ${view} .romm-ext-card:not(:has(*)) { display: none; }
${view} .romm-core-card { width: 100% !important; min-height: 150px; box-sizing: border-box; padding: 20px 22px !important; background: ${core.gunmetal} !important; border-radius: ${r.panel} !important; text-align: left !important; color: ${core.steel} !important; min-width: 0 !important; outline: none !important; box-shadow: none !important; transition: transform 120ms ease-out; }
${view} .romm-core-card.gpfocus { background: ${core.gunmetalRaised} !important; outline: none !important; box-shadow: inset 0 -3px 0 ${core.crimson} !important; transform: translateY(-2px); }
${view} .romm-core-card-title { font-size: 12px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; color: ${core.hint}; }
${view} .romm-core-card-value { font-size: 18px; font-weight: 500; color: ${core.white}; margin-top: 12px; }
${view} .romm-core-card-note { font-size: 16px; color: ${core.hint}; margin-top: 8px; }
${view} .romm-core-status-chip { display: inline-flex; align-items: center; height: 28px; padding: 0 10px; margin-top: 12px; font-size: 12px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; border-radius: ${r.small}; }
${view} .romm-ext-card { background: ${core.gunmetal}; border-radius: ${r.panel}; padding: 4px; }
${view} .romm-core-hltb-info { width: min(440px, 100%); }
${view} .romm-core-media img { max-width: 240px; border-radius: ${r.tile}; display: block; margin-bottom: 16px; }
${view} .romm-feed-row { display: flex; align-items: baseline; gap: 16px; padding: 10px 0; }
${view} .romm-feed-row + .romm-feed-row { border-top: 1px solid ${core.gunmetalRaised}; }
${view} .romm-feed-row .romm-core-label { flex: 0 0 140px; }
${view} .romm-feed-text { font-size: 16px; color: ${core.steel}; min-width: 0; }
${view} .romm-guide-row { display: flex; align-items: center; gap: 16px; padding: 8px 0; }
${view} .romm-guide-row .romm-feed-text { flex: 1 1 auto; }
${view} .romm-panel-section { display: block !important; width: 100% !important; box-sizing: border-box; background: ${core.gunmetal} !important; padding: 16px 20px !important; border: 0 !important; border-radius: ${r.panel} !important; box-shadow: none !important; outline: none !important; color: ${core.steel} !important; transition: transform 120ms ease-out; }
${view} .romm-panel-section.gpfocus { background: ${core.gunmetalRaised} !important; box-shadow: inset 0 -3px 0 ${core.crimson} !important; transform: translateY(-2px); }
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
${view} .romm-cheevo-row { background: ${core.black}; }
${view} .romm-cheevo-title { font-size: 16px; font-weight: 500; color: ${core.white}; }
${view} .romm-cheevo-desc { font-size: 16px; color: ${core.hint}; }
${view} .romm-cheevo-rarity, ${view} .romm-cheevo-date, ${view} .romm-cheevo-points, ${view} .romm-cheevo-summary-sub { font-size: 12px; color: ${core.hint}; }
${view} .romm-cheevo-summary-text { font-size: 16px; font-weight: 500; color: ${core.steel}; }
${view} .romm-cheevo-progress-bar { height: 8px; margin: 0; flex: 1 1 auto; background: ${core.black}; }
${view} .romm-gi-top { display: flex; gap: 20px; align-items: flex-start; text-align: left; }
${view} .romm-gi-cover { width: 180px; flex: 0 0 180px; display: block; border-radius: ${r.tile}; }
${view} .romm-gi-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
${view} .romm-gi-facts { display: flex; flex-direction: column; gap: 4px; }
${view} .romm-gi-fact .romm-panel-label { min-width: 0; }
${view} .romm-gi-fact .romm-panel-value { color: ${core.white}; }
${view} .romm-gi-features { flex: 0 0 auto; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; font-size: 16px; color: ${core.steel}; }
${view} .romm-gi-feature { display: flex; align-items: center; gap: 10px; line-height: 20px; }
${view} .romm-gi-feature-icon { flex: 0 0 20px; width: 20px; height: 20px; display: block; color: ${tint(core.platinum, 0.7)}; }
${view} .romm-gi-buttons { display: flex; flex-wrap: wrap; gap: 8px; margin-top: ${px(ps.sectionGapPx)}; }
${view} .romm-gi-buttons .DialogButton { width: auto !important; min-width: 0 !important; padding: 0 20px !important; height: 40px; }
${view} .romm-post-game-day { font-size: 16px; font-weight: 500; color: ${core.white}; margin-bottom: 8px; }
${view} .romm-cheevo-latest { background: ${core.gunmetalRaised}; border-radius: ${r.panel}; padding: 8px; }
${view} .romm-cheevo-latest .romm-cheevo-row { background: transparent; }
${view} .romm-cheevo-icons { display: flex; flex-wrap: wrap; gap: 8px; }
${view} .romm-cheevo-icon img { width: 52px; height: 52px; display: block; }
${view} .romm-cheevo-icon.gpfocus { box-shadow: inset 0 -3px 0 ${core.crimson} !important; transform: translateY(-2px); }
${view} .romm-slot-panel { border: 0 !important; background: ${core.black}; }
${view} .romm-slot-header { background: ${core.gunmetalRaised} !important; }
${view} .romm-slot-badge { background: ${core.black} !important; color: ${core.steel} !important; font-size: 12px; font-weight: 700; letter-spacing: 0.5px; }
${view} .romm-slot-badge-active { color: ${core.white} !important; box-shadow: inset 0 -2px 0 ${core.crimson}; }
${page} > .romm-core-scrim { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: -2; pointer-events: none; background: ${ps.scrim}; }
${view} .romm-saves-panel :is(div, span, button) { font-size: 16px !important; line-height: 1.4; }
${view} .romm-saves-panel :is(.romm-panel-section-title, .romm-core-label, .romm-slot-badge, .romm-cheevo-section-title) { font-size: 12px !important; }
${view} .romm-saves-panel .romm-panel-muted { color: ${core.hint} !important; }
${view} .romm-wizard-btn { background: ${core.gunmetalRaised} !important; color: ${core.steel} !important; border: 0 !important; border-radius: ${r.control} !important; outline: none !important; box-shadow: none !important; padding: 8px 20px !important; font-weight: 500 !important; transition: transform 120ms ease-out; }
${view} .romm-wizard-btn-primary { color: ${core.white} !important; }
${view} .romm-wizard-btn:is(.gpfocus, :focus, :focus-visible, :hover) { background: ${core.gunmetalRaised} !important; color: ${core.white} !important; outline: none !important; box-shadow: inset 0 -3px 0 ${core.crimson} !important; transform: translateY(-2px); }
${view} .romm-ext-card :is(div, span) { white-space: normal !important; text-overflow: clip !important; overflow-wrap: anywhere; }
${button} { background: ${core.gunmetalRaised} !important; color: ${core.steel} !important; border: 0 !important; border-radius: ${r.control} !important; box-shadow: none !important; font-size: 16px !important; font-weight: 500 !important; transition: transform 120ms ease-out; }
${button}.gpfocus, ${button}:focus-visible { color: ${core.white} !important; box-shadow: inset 0 -3px 0 ${core.crimson} !important; transform: translateY(-2px); outline: none !important; }
`);
  return rules.join("\n");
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
