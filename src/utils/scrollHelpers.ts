/**
 * Gamepad scroll helpers for injected game detail content.
 *
 * Steam's gamepad focus engine scrolls to focused elements automatically,
 * but its built-in handler doesn't center them reliably. These helpers
 * use a 50ms delayed scrollTo to override Steam's handler, ensuring
 * focused elements are centered (or scrolled to top) in the viewport.
 *
 * Only DialogButton works as a focusable element in this injection context —
 * Focusable wrappers around non-interactive content don't register with
 * Steam's gamepad engine when injected via routerHook.addPatch.
 */

import { currentPageStyle } from "./coreGameView";

/** Find the nearest ancestor that is actually scrollable (overflow:scroll|auto
 *  AND scrollHeight > clientHeight). */
export function findScrollParent(el: HTMLElement): HTMLElement | null {
  let parent: HTMLElement | null = el.parentElement;
  while (parent) {
    const ov = globalThis.getComputedStyle(parent).overflowY;
    if ((ov === "scroll" || ov === "auto") && parent.scrollHeight > parent.clientHeight) return parent;
    parent = parent.parentElement;
  }
  return null;
}

/** Find the outermost ancestor that is actually scrollable (overflow:scroll|auto
 *  AND scrollHeight > clientHeight). */
export function findOutermostScrollParent(el: HTMLElement): HTMLElement | null {
  let parent: HTMLElement | null = el.parentElement;
  let outermost: HTMLElement | null = null;
  while (parent) {
    const ov = globalThis.getComputedStyle(parent).overflowY;
    if ((ov === "scroll" || ov === "auto") && parent.scrollHeight > parent.clientHeight) outermost = parent;
    parent = parent.parentElement;
  }
  return outermost;
}

/** Minimal focus-event shape both DOM `FocusEvent` and React's `FocusEvent`
 *  satisfy — these helpers only ever read `currentTarget`. */
type FocusLike = { currentTarget: EventTarget | null };

/**
 * onFocus handler that scrolls the focused element to the center of the
 * scroll container. Use on DialogButton elements for gamepad navigation.
 */
export function scrollFocusedToCenter(e: FocusLike): void {
  const el = e.currentTarget as HTMLElement | null;
  setTimeout(() => {
    if (!el) return;
    const scrollParent = findScrollParent(el);
    if (scrollParent) {
      const elRect = el.getBoundingClientRect();
      const spRect = scrollParent.getBoundingClientRect();
      const targetScroll = scrollParent.scrollTop + (elRect.top - spRect.top) - spRect.height / 2 + elRect.height / 2;
      scrollParent.scrollTo({ top: targetScroll, behavior: "smooth" });
    }
  }, 50);
}

/**
 * onFocus handler that scrolls the NEAREST scroll container to its very top.
 *
 * For modal content, where the text the user has to read sits ABOVE the first
 * focusable element: Steam's focus engine only scrolls far enough to reveal the
 * focused element itself, so an intro above the first control stays permanently
 * off-screen on a controller. Put this on a wrapper around the topmost
 * selectable — React's onFocus is delivered via focusin, so it fires for a
 * focus landing on any descendant.
 *
 * Nearest, not outermost (`scrollToTop`): a modal's own scroll container is the
 * one that has to move, never the page scrolled behind it.
 */
export function scrollNearestToTop(e: FocusLike): void {
  const el = e.currentTarget as HTMLElement | null;
  setTimeout(() => {
    if (!el) return;
    findScrollParent(el)?.scrollTo({ top: 0, behavior: "smooth" });
  }, 50);
}

/**
 * onFocus handler that scrolls to the top of the scroll container.
 * Use on the Play button so navigating back up reveals the banner/hero.
 */
export function scrollToTop(e: FocusLike): void {
  const el = e.currentTarget as HTMLElement | null;
  setTimeout(() => {
    if (!el) return;
    // Use the outermost scroll parent so the banner/hero scrolls into view,
    // not just the nearest inner container.
    const scrollParent = findOutermostScrollParent(el);
    if (scrollParent) {
      scrollParent.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, 50);
}

// Resolution-relative top clearance for scrollElementToTop, derived from the
// scroll parent's clientHeight so it scales with the viewport. The QAM's fixed
// plugin-name header sits over the scroll parent's top:0, and its height scales
// with resolution / UI scale (Deck 1280x800 vs Big Picture 1080p/1440p/4K), so
// a fixed px clears the header on only one display. `fraction * clientHeight`
// lands ~64px on the Deck QAM (on-device-tuned so the heading sits just clear of
// the header, not a tick too low) and scales up on larger displays; the cap
// keeps it from over-scrolling the field back off the top on very tall
// viewports. Tunable knobs.
const SCROLL_TOP_MARGIN_FRACTION = 0.1;
const SCROLL_TOP_MARGIN_CAP = 120;

/**
 * Scroll the outermost scroll parent so `el` sits near the TOP of the scroll
 * view, clear of the QAM's fixed header, instead of Steam's default
 * center-on-focus. Used to lift a field above the on-screen keyboard, which
 * covers the lower half of the screen — plain `scrollToTop` only reaches the
 * panel's top, which can leave a mid-panel field still under the keyboard.
 *
 * The top clearance is resolution-relative (see the constants above), derived
 * from the scroll parent's clientHeight so it holds across display sizes rather
 * than clearing the header at one resolution only.
 *
 * Takes the element directly (not a focus event) so a wrapper ref can be
 * scrolled even when focus lands on a child input. The 50ms delay overrides
 * Steam's own gamepad-focus scroll, matching the other helpers here.
 */
export function scrollElementToTop(el: HTMLElement | null): void {
  setTimeout(() => {
    if (!el) return;
    const scrollParent = findOutermostScrollParent(el);
    if (!scrollParent) return;
    // Resolution-aware clearance below the scroll parent's top edge.
    const topMargin = Math.min(SCROLL_TOP_MARGIN_CAP, scrollParent.clientHeight * SCROLL_TOP_MARGIN_FRACTION);
    // Cumulative offset of `el` within the scroll content: its current distance
    // from the scroll parent's top edge (getBoundingClientRect delta accounts
    // for all nesting) plus how far the parent is already scrolled. Setting
    // scrollTop to that (minus the clearance) lands the element's top just below
    // the fixed header.
    const elRect = el.getBoundingClientRect();
    const spRect = scrollParent.getBoundingClientRect();
    const targetScroll = scrollParent.scrollTop + (elRect.top - spRect.top) - topMargin;
    // Instant, not smooth: a smooth animation runs for several frames and races
    // the per-keystroke re-renders that follow the first-keystroke trigger, so
    // the vertical scrollbar toggling mid-animation jitters the field's width.
    // An instant jump settles the scroll in one frame, before typing continues.
    scrollParent.scrollTo({ top: Math.max(0, targetScroll), behavior: "auto" });
  }, 50);
}

/**
 * The Core game page's two screens: screen one is the art and the play bar
 * (`.romm-core-playbar`, which reaches down to the footer), screen two the Core
 * page (`.romm-core-page`), one view tall, its tab content scrolling in a
 * scroller of its own (`.romm-tab-content`) as Steam's own tab content does.
 * Steam's page scroller only ever rests on one of the two: `holdScreens` puts it
 * back on the screen that holds the focus whenever anything scrolls it.
 */
type Screen = "one" | "two";

function playBarOf(from: HTMLElement): HTMLElement | null {
  return from.closest(".romm-game-view")?.querySelector<HTMLElement>(".romm-core-playbar") ?? null;
}

function screenTwoTop(bar: HTMLElement, parent: HTMLElement): number {
  const ps = currentPageStyle();
  const lead = Math.max(0, ps.tabRowGapPx - ps.topInsetPx);
  const top = parent.scrollTop + bar.getBoundingClientRect().bottom - parent.getBoundingClientRect().top + lead;
  return Math.max(0, Math.min(top, parent.scrollHeight - parent.clientHeight));
}

function snapTo(bar: HTMLElement, screen: Screen): void {
  const parent = findOutermostScrollParent(bar);
  if (!parent) return;
  const top = screen === "one" ? 0 : screenTwoTop(bar, parent);
  if (Math.abs(parent.scrollTop - top) > 1) parent.scrollTo({ top, behavior: "instant" });
}

/**
 * The screen holding the focus in *view* (the `.romm-game-view`): the DOM focus
 * first, then Steam's gamepad focus (`gpfocus`). `null` while the focus is
 * elsewhere (a menu, a modal), which leaves the scroll alone.
 */
export function focusedScreen(view: HTMLElement): Screen | null {
  const page = view.querySelector(".romm-core-page");
  const bar = view.querySelector(".romm-core-playbar");
  const active = view.ownerDocument.activeElement;
  if (active && active !== view.ownerDocument.body) {
    if (page?.contains(active)) return "two";
    if (bar?.contains(active)) return "one";
  }
  if (page?.querySelector(".gpfocus")) return "two";
  if (bar?.querySelector(".gpfocus")) return "one";
  return null;
}

/** Room kept clear around a focused element in the tab content: the footer covers the bottom 40px. */
const CONTENT_INSET = { top: 16, bottom: 56 } as const;

/**
 * Scroll *scroller* alone, by the least amount, so *el* is in its view with the
 * insets kept clear; an element taller than the view shows its top. Never
 * `scrollIntoView`, which would move Steam's page scroller too.
 */
export function keepInView(scroller: HTMLElement, el: HTMLElement): void {
  const view = scroller.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  const above = view.top + CONTENT_INSET.top - box.top;
  const below = box.bottom - (view.bottom - CONTENT_INSET.bottom);
  let delta = 0;
  if (above > 0) delta = -above;
  else if (below > 0) delta = Math.min(below, -above);
  if (delta !== 0) scroller.scrollTop = Math.max(0, scroller.scrollTop + delta);
}

/**
 * Keep Steam's page scroller on a screen, never part-way: on every focus move
 * inside *view* and on every scroll of an ancestor of it, the page goes back to
 * the screen holding the focus. Steam scrolls a newly focused element into view
 * itself, animated and to the nearest edge, and its header comes back on any
 * upward scroll; both are undone in the same frame. A focus move inside the tab
 * content also keeps the focused element in that scroller's view, after Steam's
 * own scroll (next frame) as well as at once. Returns the cleanup.
 */
export function holdScreens(view: HTMLElement): () => void {
  const doc = view.ownerDocument;
  const win = doc.defaultView;
  const settle = () => {
    const screen = focusedScreen(view);
    const bar = view.querySelector<HTMLElement>(".romm-core-playbar");
    if (screen && bar) snapTo(bar, screen);
  };
  const onScroll = (e: Event) => {
    if (e.target instanceof Node && e.target !== view && e.target.contains(view)) settle();
  };
  const onFocusIn = (e: FocusEvent) => {
    settle();
    const el = e.target instanceof HTMLElement ? e.target : null;
    const scroller = el?.closest<HTMLElement>(".romm-core-page .romm-tab-content") ?? null;
    if (el && scroller && scroller !== el) keepInView(scroller, el);
    win?.requestAnimationFrame(() => {
      settle();
      if (el && scroller && scroller !== el && el.isConnected) keepInView(scroller, el);
    });
  };
  doc.addEventListener("scroll", onScroll, true);
  view.addEventListener("focusin", onFocusIn);
  return () => {
    doc.removeEventListener("scroll", onScroll, true);
    view.removeEventListener("focusin", onFocusIn);
  };
}

/** Screen two at the top of the view, its tab row where Steam's rests when scrolled. */
export function scrollToScreenTwo(from: HTMLElement): void {
  const bar = playBarOf(from);
  if (bar) snapTo(bar, "two");
}

/**
 * Screen two with the focus on tab *tabId* (Save sync on the play bar). The
 * focus has to move: `holdScreens` would put the page back on screen one while
 * the play bar kept it.
 */
export function openScreenTwoTab(from: HTMLElement, tabId: string): void {
  from
    .closest(".romm-game-view")
    ?.querySelector<HTMLElement>(`.romm-core-page .romm-tab[data-tab-id="${CSS.escape(tabId)}"]`)
    ?.focus();
  scrollToScreenTwo(from);
}

/** Back to screen one with focus on the play button (Y on screen two). */
export function scrollToScreenOne(from: HTMLElement): void {
  const bar = playBarOf(from);
  if (!bar) return;
  bar.querySelector<HTMLElement>(".romm-native-play, .romm-btn-play, .romm-btn-download, button")?.focus();
  snapTo(bar, "one");
}
