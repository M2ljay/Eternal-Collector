/**
 * The Quick Access panel's stylesheet on Windows (`components/QamRows.tsx`): Core's Option B rows and its primary
 * button, in Core's values (Eternal Core `coreFocus.ts`: focus plate `#4B545D`, crimson `#E0314A`, primary rest
 * `#2A2F36`). Every selector is the plugin's own `romm-qam-` class, so nothing reaches Steam's or another plugin's
 * elements. No gradients, no rings; the bar and the short line are Core's (`focusCss`, `PRIMARY_LINE`). When Core's
 * plugin kit is published, a row's focus is the kit's own `focusCss("row")` (`qamCss(kit)`), so the plate and bar are
 * exactly Core's; the plugin's copy of the same values is the fallback.
 */

import { core, coreRadii } from "../theme/coreTokens";
import { DEFAULT_FOCUS, PRIMARY_FILL, PRIMARY_LINE, focusCss } from "./coreFocus";
import { kitFocusRule, type EternalKit } from "./eternalKit";

export const QAM_LOOK = {
  rowMinPx: 40,
  rowPadXPx: 12,
  hairline: "rgba(255, 255, 255, 0.08)",
  labelPx: 14,
  valuePx: 12,
  notePx: 12,
  primaryHeightPx: 40,
  primaryRest: core.gunmetalRaised,
} as const;

const L = QAM_LOOK;
const row = focusCss("row", DEFAULT_FOCUS);
const line = PRIMARY_LINE;

/** The panel's stylesheet; *kit* (Core's plugin kit, when published) supplies the row focus. */
export function qamCss(kit: EternalKit | null = null): string {
  const rowFocus = kitFocusRule([".romm-qam-row"], "row", kit) || `.romm-qam-row:is(.gpfocus,:focus-visible){${row}}`;
  return `
.romm-qam-row{position:relative;display:flex;align-items:center;justify-content:space-between;gap:12px;box-sizing:border-box;width:100%;min-height:${L.rowMinPx}px;padding:8px ${L.rowPadXPx}px 8px ${L.rowPadXPx + 4}px;margin:0;border:0;border-bottom:1px solid ${L.hairline};border-radius:${coreRadii.control}px;background:transparent;color:${core.steel};box-shadow:none;outline:none}
${rowFocus}
.romm-qam-row-text{display:flex;flex-direction:column;min-width:0;flex:1 1 auto}
.romm-qam-row-label{font-size:${L.labelPx}px;font-weight:500;line-height:20px;color:${core.white};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.romm-qam-row-note{font-size:${L.notePx}px;line-height:16px;color:${core.hint};white-space:normal}
.romm-qam-row-value{flex:0 0 auto;max-width:62%;display:inline-flex;align-items:center;justify-content:flex-end;gap:6px;text-align:right;font-size:${L.valuePx}px;line-height:16px;color:${core.hint};font-variant-numeric:tabular-nums}
.romm-qam-row-chevron{flex:0 0 auto;display:inline-flex;color:${core.hint}}
.romm-qam-row:is(.gpfocus,:focus-visible) :is(.romm-qam-row-value,.romm-qam-row-chevron,.romm-qam-row-note){color:${core.steel}}
.romm-qam-row-quiet .romm-qam-row-label{font-size:13px;font-weight:400;color:${core.steel}}
.romm-qam-row-disabled{opacity:.5}
.romm-qam-toggle{border-bottom:1px solid ${L.hairline}}
.romm-qam-primary-wrap{padding:6px 0 4px}
.romm-qam-primary{position:relative;display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:100%;height:${L.primaryHeightPx}px;margin:0;padding:0 16px;border:0;border-radius:${coreRadii.control}px;background:${L.primaryRest};color:${core.white};font-size:15px;font-weight:600;box-shadow:none;outline:none}
.romm-qam-primary:is(.gpfocus,:focus-visible){background:${PRIMARY_FILL};color:#FFFFFF}
.romm-qam-primary:is(.gpfocus,:focus-visible)::after{content:"";position:absolute;left:50%;bottom:${line.bottomPx}px;width:${line.widthPx}px;height:${line.heightPx}px;margin-left:${-line.widthPx / 2}px;border-radius:${line.heightPx}px;background:#FFFFFF;pointer-events:none}
.romm-qam-primary-disabled{opacity:.5}
.romm-qam-primary-note{margin-top:6px;font-size:${L.notePx}px;line-height:16px;color:${core.hint}}
`;
}

/** The stylesheet without the kit: the plugin's own copy of Core's focus. */
export const QAM_CSS = qamCss(null);
