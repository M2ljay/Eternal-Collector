/**
 * Eternal's plugin kit (Core 3.5.1+, Core's docs/eternal/PLUGIN-KIT.md): `window.__eternalKit` (version 1) and
 * `window.__eternalKit2` (version 2, Core 3.5.5, the same members plus the bus), published by Core's Big Picture
 * plugin. The Collector draws its Quick Access and settings rows, toggles and focus with it, and raises its toasts
 * through it, when Core publishes it; without Core (the Deck, an older Core, a kit that failed to load) it keeps its
 * own look. Only version 1 members are used, each behind `has()`, and nothing here throws: the kit answers `""` or
 * `false` instead of throwing, and so does this module.
 *
 * Contract: docs/architecture/plugin-kit.md.
 */

import type { ReactNode } from "react";

export type KitToastKind = "core" | "info" | "attention";

export interface EternalKit {
  version: number;
  colors: { crimson: string; focusPlate: string; text: string; secondary: string; hint: string; background: string };
  css: string;
  focusCss: (kind: "row" | "under" | "tile") => string;
  toast: (
    options: { title?: string; body: string; kind?: KitToastKind; durationMs?: number },
    sender?: string,
  ) => boolean;
  has: (feature: string) => boolean;
  components: Record<string, unknown>;
}

/** The name the kit puts after Core's mark on The Collector's toasts: *Core · The Collector · <title>*. */
export const KIT_SENDER = "The Collector";

/** Version 1's components, by the feature `has()` answers for each. */
export const KIT_COMPONENTS = {
  row: "Row",
  toggle: "Toggle",
  plate: "Plate",
  section: "Section",
  hint: "Hint",
  page: "Page",
} as const;

export type KitFeature = keyof typeof KIT_COMPONENTS;

function usable(raw: unknown, version: number): EternalKit | null {
  if (typeof raw !== "object" || raw === null) return null;
  const kit = raw as Partial<EternalKit>;
  if (kit.version !== version || typeof kit.has !== "function") return null;
  return kit as EternalKit;
}

/**
 * Core's kit on *win* (Big Picture's window by default): version 2 when Core publishes it, else version 1, else null.
 * Version 2 carries every version 1 member with the same meaning, so either draws the same rows.
 */
export function eternalKit(win: unknown = typeof window !== "undefined" ? window : undefined): EternalKit | null {
  try {
    const host = win as { __eternalKit2?: unknown; __eternalKit?: unknown } | undefined;
    return usable(host?.__eternalKit2, 2) ?? usable(host?.__eternalKit, 1);
  } catch {
    return null;
  }
}

/** Whether *kit* offers *feature* and, for a drawn feature, the component that draws it. */
export function kitOffers(kit: EternalKit | null, feature: KitFeature | "toast"): boolean {
  try {
    if (!kit || kit.has(feature) !== true) return false;
    if (feature === "toast") return typeof kit.toast === "function";
    return typeof kit.components[KIT_COMPONENTS[feature]] === "function";
  } catch {
    return false;
  }
}

/** The kit's component for *feature*, or null when the kit does not offer it. */
export function kitComponent<P>(kit: EternalKit | null, feature: KitFeature): ((props: P) => ReactNode) | null {
  if (!kitOffers(kit, feature)) return null;
  return kit!.components[KIT_COMPONENTS[feature]] as (props: P) => ReactNode;
}

/** The kit's stylesheet, or "" when there is none or it carries what an injected sheet must not. */
export function kitCss(kit: EternalKit | null): string {
  try {
    const css = kit && typeof kit.css === "string" ? kit.css : "";
    return /<\/style|:has\(|\[class[*^$~|]?=/i.test(css) ? "" : css;
  } catch {
    return "";
  }
}

/**
 * Core's focus for *selectors* as one CSS rule (the kit's `focusCss(kind)` declarations under
 * `:is(.gpfocus, :focus-visible)`), or "" when the kit is absent or answers nothing: the caller keeps its own rule.
 */
export function kitFocusRule(
  selectors: readonly string[],
  kind: "row" | "under" | "tile",
  kit: EternalKit | null,
): string {
  try {
    const declarations = kit && typeof kit.focusCss === "function" ? String(kit.focusCss(kind)).trim() : "";
    if (!declarations || /[{}<]|:has\(|\[class/.test(declarations)) return "";
    const list = selectors.filter(Boolean).map((sel) => `${sel}:is(.gpfocus,:focus-visible)`);
    return list.length ? `${list.join(",")}{${declarations}}` : "";
  } catch {
    return "";
  }
}

/** A toast through Core's toaster (Core's mark on it) when the kit offers toasts; false when it does not or refused. */
export function kitToast(
  body: string,
  options: { title?: string; kind?: KitToastKind; durationMs?: number } = {},
  kit: EternalKit | null = eternalKit(),
): boolean {
  try {
    if (!kitOffers(kit, "toast")) return false;
    const { title, kind = "core", durationMs } = options;
    return (
      kit!.toast(
        { body, kind, ...(title !== undefined ? { title } : {}), ...(durationMs !== undefined ? { durationMs } : {}) },
        KIT_SENDER,
      ) === true
    );
  } catch {
    return false;
  }
}

/** Text the kit's components take: a string or a number (anything else draws nothing there). */
export function isKitText(value: unknown): value is string | number {
  return typeof value === "string" || (typeof value === "number" && Number.isFinite(value));
}
