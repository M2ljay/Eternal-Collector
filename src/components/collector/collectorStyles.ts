import { core } from "../../theme/coreTokens";

/**
 * The Collector's stylesheet. Rendered as a <style> element by the console page
 * itself, so nothing is injected into Steam's document while the plugin is
 * unloaded, and every selector is prefixed `tc-` so none can reach Steam's own
 * elements. No Steam class names are used: they are hashed per build.
 *
 * Colours come from the Core palette (`theme/coreTokens.ts`). The fixed greys left
 * in the `tc-case` shapes draw the physical cases and cartridges.
 */

/**
 * Core's cover focus ("Kinetic Dock", Eternal Core `CORE_COVER_FOCUS` in coreFocus.ts, Core 3.4.20 without the
 * neighbour dim): the focused cover lifts 8px and grows 2.2%, brightens a touch and drops a shadow, and the 28 x 3
 * crimson line scales in 4px up inside the art over a dark scrim. No ring and no plate behind the case.
 */
export const COVER_FOCUS = {
  liftPx: 8,
  scale: 1.022,
  durInMs: 222,
  durOutMs: 190,
  easeIn: "cubic-bezier(0.2, 1.15, 0.35, 1)",
  easeOut: "cubic-bezier(0.25, 0.9, 0.3, 1)",
  focusedFilter: "brightness(1.07) contrast(1.04)",
  focusedShadow: "0 16px 26px -6px rgba(0, 0, 0, 0.9)",
  bar: "#E0314A",
  barWidthPx: 28,
  barHeightPx: 3,
  barBottomPx: 4,
  barScrim: "0 2px 10px 4px rgba(0, 0, 0, 0.65)",
} as const;

/**
 * The strip over the grid, as Core's Library draws it: the focused game's title on the left, the console's game count
 * on the right (caps, tabular figures). One fixed height from the first paint, so nothing below moves.
 */
export const STRIP = { heightPx: 32, titlePx: 22, countPx: 14, titleColor: "#F5F7FA" } as const;

const K = COVER_FOCUS;
const FOCUSED = ":is(.tc-case.tc-focus,.tc-case.gpfocus,.tc-case:focus-visible)";

/**
 * Black means starfield (tour 3.4.24, capture 74: "a black background with no stars at 50%,30%" on div.tc-page). The
 * backdrop is the black, a stacking context of its own, holding Core's starfield canvas at the back (`CoreStars`); the
 * page scrolls over it, transparent, so the stars stay put while the grid moves.
 */
export const BACKDROP_CSS = `
.tc-backdrop{position:absolute;inset:0;overflow:hidden;isolation:isolate;background:${core.black}}
.tc-backdrop>.tc-stars{display:block;position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none}`;

/**
 * Core 3.4.26 (AM8, tour 3.4.25 capture 74: the last row ran under Steam's footer, MENU and SELECT drawn over the
 * covers). The console page takes the footer fade Core's Library and game pages use (Eternal Core `GAME_FOOTER_FADE`,
 * Core's approved gradient exception), in the footer's own band at the bottom (`CORE_BACKING.footerPx`), over the page
 * and under Steam's footer; and the page keeps the footer's height plus Core's grid clearance (`gridClearPx`) free at
 * its end, as scroll padding too, so the last row scrolls clear of the hints.
 */
export const FOOTER = {
  heightPx: 41,
  clearPx: 72,
  fade: "linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.92) 45%, #000 100%)",
} as const;
const PAGE_BOTTOM_PX = FOOTER.heightPx + FOOTER.clearPx;

export const COLLECTOR_CSS = `${BACKDROP_CSS}
.tc-page{position:absolute;inset:0;overflow-y:auto;background:transparent;color:${core.steel};padding:64px 48px ${PAGE_BOTTOM_PX}px;box-sizing:border-box;scroll-padding-bottom:${PAGE_BOTTOM_PX}px}
.tc-footer-fade{position:absolute;left:0;right:0;bottom:0;height:${FOOTER.heightPx}px;z-index:1;pointer-events:none;background-image:${FOOTER.fade}}
.tc-page__head{display:flex;align-items:baseline;gap:16px;margin-bottom:10px}
.tc-page__title{font-size:30px;font-weight:700;color:${core.white};margin:0}
.tc-strip{display:flex;align-items:baseline;justify-content:space-between;gap:24px;height:${STRIP.heightPx}px;margin-bottom:8px;overflow:hidden}
.tc-strip__title{flex:1 1 auto;min-width:0;font-size:${STRIP.titlePx}px;font-weight:600;line-height:${STRIP.heightPx}px;color:${STRIP.titleColor};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-page__count{flex:0 0 auto;font-size:${STRIP.countPx}px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-variant-numeric:tabular-nums;line-height:${STRIP.heightPx}px;color:${core.hint}}
.tc-page__section{font-size:15px;letter-spacing:.08em;text-transform:uppercase;color:${core.steel};opacity:.75;margin:22px 0 10px}
.tc-page__status{font-size:15px;color:${core.steel};opacity:.8;padding:12px 0}
.tc-grid{display:flex;flex-direction:column;gap:18px}
.tc-grid__row{display:flex;gap:18px}

.tc-case{flex:0 0 auto;width:180px;box-sizing:border-box;padding:10px;border-radius:6px;background:transparent;cursor:pointer;outline:none;box-shadow:none}
.tc-case.tc-focus,.tc-case.gpfocus,.tc-case:focus-visible{background:transparent;box-shadow:none;outline:none;transform:none}
.tc-case--continue{width:260px}
.tc-case__shell{position:relative;width:100%;overflow:hidden;background:${core.gunmetal};border:1px solid ${core.gunmetalRaised};box-sizing:border-box;
  transform-origin:50% 50%;transform:none;filter:none;box-shadow:none;
  transition:transform ${K.durOutMs}ms ${K.easeOut},filter ${K.durOutMs}ms ease-out,box-shadow ${K.durOutMs}ms ease-out}
${FOCUSED} .tc-case__shell{transform:translate3d(0,-${K.liftPx}px,0) scale(${K.scale});filter:${K.focusedFilter};box-shadow:${K.focusedShadow};will-change:transform;
  transition:transform ${K.durInMs}ms ${K.easeIn},filter 120ms ease-out,box-shadow 140ms ease-out}
.tc-case__shell::after{content:"";position:absolute;z-index:5;left:50%;bottom:${K.barBottomPx}px;width:${K.barWidthPx}px;height:${K.barHeightPx}px;
  border-radius:${K.barHeightPx / 2}px;background:${K.bar};box-shadow:${K.barScrim};transform:translateX(-50%) scaleX(.25);opacity:0;pointer-events:none;
  transition:transform 180ms cubic-bezier(0.22, 1.3, 0.36, 1),opacity 130ms ease-out}
${FOCUSED} .tc-case__shell::after{transform:translateX(-50%) scaleX(1);opacity:1}
@media (prefers-reduced-motion: reduce){.tc-case__shell,.tc-case__shell::after{transition:none}}
.tc-case__art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.tc-case__fallback{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:10px;text-align:center;
  font-size:14px;font-weight:600;color:${core.steel}}
.tc-case--dvd-case .tc-case__shell,.tc-case--keep-case .tc-case__shell{aspect-ratio:7/10;border-radius:4px;border-top:10px solid #2b3036}
.tc-case--gc-box .tc-case__shell{aspect-ratio:14/19;border-radius:4px;border-top:8px solid #2b3036}
.tc-case--jewel-case .tc-case__shell{aspect-ratio:1/1;border-radius:2px;border-left:8px solid #2b3036}
.tc-case--snes-cart .tc-case__shell{aspect-ratio:10/8;border-radius:8px 8px 3px 3px;border:8px solid #8a8f96;border-top-width:16px}
.tc-case--n64-cart .tc-case__shell{aspect-ratio:10/8;border-radius:16px 16px 4px 4px;border:8px solid #2b2f35;border-top-width:16px}
.tc-case--nes-cart .tc-case__shell{aspect-ratio:3/4;border-radius:4px;border:7px solid #3a3f46;border-top-width:14px}
.tc-case--small-cart .tc-case__shell{aspect-ratio:1/1;border-radius:4px 14px 4px 4px;border:7px solid #4a5058}
.tc-case--umd .tc-case__shell{aspect-ratio:9/10;border-radius:8px 8px 40px 40px;border:6px solid ${core.gunmetal}}
.tc-case__name{font-size:14px;font-weight:600;color:${core.white};margin-top:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-case__meta{font-size:12px;opacity:.8;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-case__chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
.tc-chip{font-size:11px;line-height:16px;padding:1px 7px;border-radius:9px;border:1px solid ${core.gunmetalRaised};color:${core.steel};white-space:nowrap}
.tc-chip--synced{border-color:${core.success};color:${core.success}}
.tc-chip--pending{border-color:${core.warning};color:${core.warning}}
.tc-chip--conflict{border-color:${core.crimson};color:${core.white};background:${core.crimson}}
.tc-chip--hardcore{border-color:${core.crimson}}
.tc-chip--award{border-color:${core.crimson};color:${core.white}}
.tc-more{margin-top:20px}
`;
