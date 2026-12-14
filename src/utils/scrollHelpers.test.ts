import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  findScrollParent,
  findOutermostScrollParent,
  scrollToTop,
  scrollNearestToTop,
  scrollFocusedToCenter,
  scrollElementToTop,
  scrollToScreenOne,
  scrollToScreenTwo,
  focusedScreen,
  holdScreens,
  keepInView,
  openScreenTwoTab,
  returnToPlayBar,
  GLIDE_DEADLINE_MS,
  PAGE_SLIDE_MS,
  pageSlideEase,
} from "./scrollHelpers";

/**
 * happy-dom does not compute layout. Set `scrollHeight` / `clientHeight` and
 * `getBoundingClientRect` explicitly so the helpers can decide scrollability
 * without a real browser.
 */
function makeElement(opts: {
  overflowY?: string;
  scrollHeight?: number;
  clientHeight?: number;
  rect?: { top: number; height: number };
}): HTMLDivElement {
  const el = document.createElement("div");
  if (opts.overflowY) el.style.overflowY = opts.overflowY;
  if (opts.scrollHeight !== undefined) {
    Object.defineProperty(el, "scrollHeight", { value: opts.scrollHeight, configurable: true });
  }
  if (opts.clientHeight !== undefined) {
    Object.defineProperty(el, "clientHeight", { value: opts.clientHeight, configurable: true });
  }
  if (opts.rect) {
    const r = opts.rect;
    el.getBoundingClientRect = () =>
      ({
        top: r.top,
        height: r.height,
        bottom: r.top + r.height,
        left: 0,
        right: 0,
        width: 0,
        x: 0,
        y: r.top,
        toJSON: () => ({}),
      }) as DOMRect;
  }
  return el;
}

/** Build a chain root → ... → leaf, append each to its parent, mount root in body. */
function chain(...elements: HTMLElement[]): HTMLElement {
  for (let i = 0; i < elements.length - 1; i++) {
    elements[i]!.appendChild(elements[i + 1]!); // i and i+1 both < elements.length
  }
  document.body.appendChild(elements[0]!); // caller always passes ≥1 element
  return elements[elements.length - 1]!;
}

afterEach(() => {
  while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
});

describe("findScrollParent", () => {
  it("returns the first ancestor with overflow:auto AND scrollHeight > clientHeight", () => {
    const outer = makeElement({ overflowY: "auto", scrollHeight: 2000, clientHeight: 600 });
    const inner = makeElement({ overflowY: "auto", scrollHeight: 1000, clientHeight: 400 });
    const leaf = makeElement({});
    chain(outer, inner, leaf);

    expect(findScrollParent(leaf)).toBe(inner);
  });

  it("returns the first ancestor with overflow:scroll AND scrollHeight > clientHeight", () => {
    const outer = makeElement({ overflowY: "scroll", scrollHeight: 1500, clientHeight: 500 });
    const leaf = makeElement({});
    chain(outer, leaf);

    expect(findScrollParent(leaf)).toBe(outer);
  });

  it("skips an ancestor with overflow:auto but scrollHeight === clientHeight (regression-trigger case)", () => {
    // The Steam Beta wrapper case: overflow style is set but the wrapper has
    // no scrollable content of its own. Walk must skip it and find the real
    // scroll container further up.
    const real = makeElement({ overflowY: "auto", scrollHeight: 2000, clientHeight: 600 });
    const fakeWrapper = makeElement({ overflowY: "auto", scrollHeight: 500, clientHeight: 500 });
    const leaf = makeElement({});
    chain(real, fakeWrapper, leaf);

    expect(findScrollParent(leaf)).toBe(real);
  });

  it("skips an ancestor with overflow:hidden even when scrollHeight > clientHeight", () => {
    const hidden = makeElement({ overflowY: "hidden", scrollHeight: 2000, clientHeight: 600 });
    const leaf = makeElement({});
    chain(hidden, leaf);

    expect(findScrollParent(leaf)).toBeNull();
  });

  it("returns null when no scrollable ancestor exists", () => {
    const a = makeElement({ overflowY: "visible", scrollHeight: 600, clientHeight: 600 });
    const b = makeElement({ overflowY: "visible", scrollHeight: 600, clientHeight: 600 });
    const leaf = makeElement({});
    chain(a, b, leaf);

    expect(findScrollParent(leaf)).toBeNull();
  });
});

describe("findOutermostScrollParent", () => {
  it("returns the outermost scrollable ancestor when multiple exist", () => {
    const outer = makeElement({ overflowY: "auto", scrollHeight: 2000, clientHeight: 600 });
    const inner = makeElement({ overflowY: "auto", scrollHeight: 1000, clientHeight: 400 });
    const leaf = makeElement({});
    chain(outer, inner, leaf);

    expect(findOutermostScrollParent(leaf)).toBe(outer);
  });

  it("skips outer non-scrollable wrapper (issue #767 — inner scrollable, outer overflow:auto but no scrollable content)", () => {
    // The literal Steam Beta May 13 2026 regression: a new outer wrapper has
    // overflow:auto but no overflow content. Walking outward must not land on
    // it — the real page scroll container is the inner element.
    const fakeOuter = makeElement({ overflowY: "auto", scrollHeight: 600, clientHeight: 600 });
    const realInner = makeElement({ overflowY: "auto", scrollHeight: 2000, clientHeight: 600 });
    const leaf = makeElement({});
    chain(fakeOuter, realInner, leaf);

    expect(findOutermostScrollParent(leaf)).toBe(realInner);
  });

  it("returns null when no scrollable ancestor exists", () => {
    const a = makeElement({ overflowY: "visible", scrollHeight: 600, clientHeight: 600 });
    const leaf = makeElement({});
    chain(a, leaf);

    expect(findOutermostScrollParent(leaf)).toBeNull();
  });
});

describe("scrollToTop", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("calls scrollTo({ top: 0, behavior: 'smooth' }) on the resolved scroll parent after the 50ms timer", () => {
    const outer = makeElement({ overflowY: "auto", scrollHeight: 2000, clientHeight: 600 });
    const leaf = makeElement({});
    chain(outer, leaf);
    const scrollTo = vi.fn();
    outer.scrollTo = scrollTo as unknown as typeof outer.scrollTo;

    scrollToTop({ currentTarget: leaf });
    expect(scrollTo).not.toHaveBeenCalled();
    vi.runAllTimers();

    expect(scrollTo).toHaveBeenCalledOnce();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("is a no-op when no scroll parent is found", () => {
    const wrapper = makeElement({ overflowY: "visible", scrollHeight: 600, clientHeight: 600 });
    const leaf = makeElement({});
    chain(wrapper, leaf);
    const scrollTo = vi.fn();
    wrapper.scrollTo = scrollTo as unknown as typeof wrapper.scrollTo;

    scrollToTop({ currentTarget: leaf });
    vi.runAllTimers();

    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe("scrollNearestToTop", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("scrolls the NEAREST scroll parent to the very top, leaving the outer one alone", () => {
    // A modal's own scroll container nested inside the scrolled page behind it:
    // only the inner one may move, or the modal jumps around on the page.
    const outer = makeElement({ overflowY: "auto", scrollHeight: 4000, clientHeight: 800 });
    const inner = makeElement({ overflowY: "auto", scrollHeight: 2000, clientHeight: 600 });
    const leaf = makeElement({});
    chain(outer, inner, leaf);
    const outerScrollTo = vi.fn();
    const innerScrollTo = vi.fn();
    outer.scrollTo = outerScrollTo as unknown as typeof outer.scrollTo;
    inner.scrollTo = innerScrollTo as unknown as typeof inner.scrollTo;

    scrollNearestToTop({ currentTarget: leaf });
    expect(innerScrollTo).not.toHaveBeenCalled();
    vi.runAllTimers();

    expect(innerScrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: "smooth" });
    expect(outerScrollTo).not.toHaveBeenCalled();
  });

  it("is a no-op when no scroll parent is found", () => {
    const wrapper = makeElement({ overflowY: "visible", scrollHeight: 600, clientHeight: 600 });
    const leaf = makeElement({});
    chain(wrapper, leaf);
    const scrollTo = vi.fn();
    wrapper.scrollTo = scrollTo as unknown as typeof wrapper.scrollTo;

    scrollNearestToTop({ currentTarget: leaf });
    vi.runAllTimers();

    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe("scrollFocusedToCenter", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("centers the focused element in the resolved scroll parent", () => {
    // container at viewport top 0, 600px tall, scrolled 100px.
    // focused at viewport top 500, 50px tall.
    // expected targetScroll = 100 + (500 - 0) - (600 / 2) + (50 / 2) = 325
    const container = makeElement({
      overflowY: "auto",
      scrollHeight: 2000,
      clientHeight: 600,
      rect: { top: 0, height: 600 },
    });
    container.scrollTop = 100;
    const leaf = makeElement({ rect: { top: 500, height: 50 } });
    chain(container, leaf);
    const scrollTo = vi.fn();
    container.scrollTo = scrollTo as unknown as typeof container.scrollTo;

    scrollFocusedToCenter({ currentTarget: leaf });
    vi.runAllTimers();

    expect(scrollTo).toHaveBeenCalledOnce();
    expect(scrollTo).toHaveBeenCalledWith({ top: 325, behavior: "smooth" });
  });

  it("is a no-op when no scroll parent is found", () => {
    const wrapper = makeElement({ overflowY: "visible", scrollHeight: 600, clientHeight: 600 });
    const leaf = makeElement({ rect: { top: 0, height: 50 } });
    chain(wrapper, leaf);
    const scrollTo = vi.fn();
    wrapper.scrollTo = scrollTo as unknown as typeof wrapper.scrollTo;

    scrollFocusedToCenter({ currentTarget: leaf });
    vi.runAllTimers();

    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe("scrollElementToTop", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("derives the top clearance from the OUTERMOST scroll parent's clientHeight (fraction path) after the 50ms timer", () => {
    // Outermost container: clientHeight 600, at viewport top 0, already scrolled
    // 100px. element at viewport top 400, 40px tall.
    // margin = min(120 cap, 600 * 0.10) = min(120, 60) = 60
    // expected targetScroll = 100 + (400 - 0) - 60 = 440
    const outer = makeElement({
      overflowY: "auto",
      scrollHeight: 2000,
      clientHeight: 600,
      rect: { top: 0, height: 600 },
    });
    outer.scrollTop = 100;
    const inner = makeElement({
      overflowY: "auto",
      scrollHeight: 1000,
      clientHeight: 400,
      rect: { top: 0, height: 400 },
    });
    const leaf = makeElement({ rect: { top: 400, height: 40 } });
    chain(outer, inner, leaf);
    const scrollTo = vi.fn();
    outer.scrollTo = scrollTo as unknown as typeof outer.scrollTo;

    scrollElementToTop(leaf);
    expect(scrollTo).not.toHaveBeenCalled();
    vi.runAllTimers();

    expect(scrollTo).toHaveBeenCalledOnce();
    // Instant (behavior: "auto") — the smooth animation raced typing re-renders
    // and jittered the field width, so the scroll settles in one frame.
    expect(scrollTo).toHaveBeenCalledWith({ top: 440, behavior: "auto" });
  });

  it("caps the top clearance on a tall viewport (cap path)", () => {
    // clientHeight 2000 → 2000 * 0.10 = 200, capped at 120.
    // expected targetScroll = 0 + (500 - 0) - 120 = 380
    const outer = makeElement({
      overflowY: "auto",
      scrollHeight: 5000,
      clientHeight: 2000,
      rect: { top: 0, height: 2000 },
    });
    outer.scrollTop = 0;
    const leaf = makeElement({ rect: { top: 500, height: 40 } });
    chain(outer, leaf);
    const scrollTo = vi.fn();
    outer.scrollTo = scrollTo as unknown as typeof outer.scrollTo;

    scrollElementToTop(leaf);
    vi.runAllTimers();

    expect(scrollTo).toHaveBeenCalledWith({ top: 380, behavior: "auto" });
  });

  it("clamps the target to 0 when the element sits above the margin (never scrolls negative)", () => {
    const outer = makeElement({
      overflowY: "auto",
      scrollHeight: 2000,
      clientHeight: 600,
      rect: { top: 0, height: 600 },
    });
    outer.scrollTop = 0;
    // element only 5px below the container top; margin = min(120, 600*0.10) = 60
    // → raw target 0 + 5 - 60 = -55 → clamp 0.
    const leaf = makeElement({ rect: { top: 5, height: 40 } });
    chain(outer, leaf);
    const scrollTo = vi.fn();
    outer.scrollTo = scrollTo as unknown as typeof outer.scrollTo;

    scrollElementToTop(leaf);
    vi.runAllTimers();

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "auto" });
  });

  it("is a no-op when no scroll parent is found", () => {
    const wrapper = makeElement({ overflowY: "visible", scrollHeight: 600, clientHeight: 600 });
    const leaf = makeElement({ rect: { top: 0, height: 40 } });
    chain(wrapper, leaf);
    const scrollTo = vi.fn();
    wrapper.scrollTo = scrollTo as unknown as typeof wrapper.scrollTo;

    scrollElementToTop(leaf);
    vi.runAllTimers();

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("is a no-op when the element is null", () => {
    // Guards the searchFieldRef.current === null case before first mount.
    expect(() => {
      scrollElementToTop(null);
      vi.runAllTimers();
    }).not.toThrow();
  });
});

/** A rect that follows a scroller: *docTop* is the element's top in the scroller's content. */
function follow(el: HTMLElement, scroller: HTMLElement, docTop: number, height: number, viewTop = 0): void {
  el.getBoundingClientRect = () => {
    const top = viewTop + docTop - scroller.scrollTop;
    return {
      top,
      height,
      bottom: top + height,
      left: 0,
      right: 0,
      width: 0,
      x: 0,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
  };
}

describe("the Core page's two screens", () => {
  // Measured from the 2026-12-02 TV snapshots (SoulCalibur III, a 1348 x 758
  // view): Steam's header 638px, the play bar 120px, screen two one view tall
  // plus the 8px lead, so the page scroller ends at 766, where Steam's own
  // page rests when scrolled.
  function page(opts: { reduced?: boolean; held?: boolean } = {}) {
    const scroller = makeElement({ overflowY: "scroll", scrollHeight: 1524, clientHeight: 758 });
    scroller.getBoundingClientRect = () => ({ top: 0, height: 758, bottom: 758 }) as DOMRect;
    scroller.scrollTop = 0;
    scroller.scrollTo = vi.fn((o: ScrollToOptions) => {
      scroller.scrollTop = o.top ?? 0;
    }) as unknown as typeof scroller.scrollTo;
    const view = document.createElement("div");
    view.className = "romm-game-view";
    const bar = document.createElement("div");
    bar.className = "romm-core-playbar";
    follow(bar, scroller, 638, 120);
    const play = document.createElement("button");
    play.className = "romm-native-play";
    bar.appendChild(play);
    const below = document.createElement("div");
    below.className = "romm-core-page";
    const tab = document.createElement("button");
    tab.className = "romm-tab";
    const content = document.createElement("div");
    content.className = "romm-tab-content";
    content.getBoundingClientRect = () => ({ top: 98, height: 660, bottom: 758 }) as DOMRect;
    content.scrollTop = 0;
    const items = [0, 1, 2, 3].map((n) => {
      const item = document.createElement("button");
      item.className = "romm-panel-section";
      follow(item, content, n * 320, 300, 98);
      content.appendChild(item);
      return item;
    });
    below.append(tab, content);
    chain(scroller, view);
    view.append(bar, below);
    frames.clear();
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb: FrameRequestCallback) => {
      frameId += 1;
      frames.set(frameId, cb);
      return frameId;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id: number) => {
      frames.delete(id);
    });
    vi.spyOn(window, "matchMedia").mockImplementation(
      (q: string) => ({ matches: !!opts.reduced && q === "(prefers-reduced-motion: reduce)" }) as MediaQueryList,
    );
    const release = opts.held === false ? () => {} : holdScreens(view);
    return { scroller, view, bar, play, below, tab, content, items, release };
  }

  // Animation frames are run by the test, on a clock it moves: each frame()
  // runs the callbacks queued so far, *ms* after the previous one.
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;
  let clock = 1000;
  const scrolled = (el: HTMLElement) => el.dispatchEvent(new Event("scroll"));
  const frame = (ms = 16) => {
    clock += ms;
    const due = [...frames.values()];
    frames.clear();
    for (const cb of due) cb(clock);
  };
  /** Run frames until nothing is queued: a slide plays out to its end. */
  const runSlide = () => {
    for (let i = 0; i < 200 && frames.size > 0; i++) frame();
  };
  const calls = (el: HTMLElement) => vi.mocked(el.scrollTo).mock.calls.map((c) => c[0] as unknown as ScrollToOptions);
  const last = (el: HTMLElement) => calls(el)[calls(el).length - 1];
  const tops = (el: HTMLElement) => calls(el).map((c) => c.top);

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("tells which screen holds the focus: the DOM focus first, then Steam's gpfocus", () => {
    const { view, play, tab, release } = page();
    expect(focusedScreen(view)).toBeNull();
    play.focus();
    expect(focusedScreen(view)).toBe("one");
    tab.focus();
    expect(focusedScreen(view)).toBe("two");
    tab.blur();
    play.classList.add("gpfocus");
    expect(focusedScreen(view)).toBe("one");
    release();
  });

  it("slides down to screen two, its tabs where Steam's rest, on Core's out-curve over Core's slide length", () => {
    const { scroller, play, tab, release } = page();
    play.focus();
    tab.focus();
    frame(); // the focus move's settle starts the slide
    frame(0); // its first frame, where the page is
    frame(PAGE_SLIDE_MS / 2);
    expect(scroller.scrollTop).toBe(Math.round(766 * pageSlideEase(0.5)));
    expect(scroller.scrollTop).toBeGreaterThan(766 / 2);
    frame(PAGE_SLIDE_MS / 2);
    expect(scroller.scrollTop).toBe(766);
    expect(calls(scroller).every((c) => c.behavior === "instant")).toBe(true);
    expect(frames.size).toBe(0);
    release();
  });

  it("leaves the slide's own scroll events alone and lets it end where it was going", () => {
    const { scroller, tab, release } = page();
    tab.focus();
    frame();
    for (let i = 0; i < 40 && frames.size > 0; i++) {
      frame();
      scrolled(scroller);
    }
    expect(scroller.scrollTop).toBe(766);
    const written = tops(scroller);
    expect(written).toEqual([...written].sort((x, y) => (x ?? 0) - (y ?? 0)));
    release();
  });

  it("starts the slide on Steam's own first scroll for the newly focused element, from where it left the page", () => {
    const { scroller, tab, release } = page();
    tab.focus();
    scroller.scrollTop = 40;
    scrolled(scroller);
    frame(0);
    expect(calls(scroller)[0]).toEqual({ top: 40, behavior: "instant" });
    runSlide();
    expect(scroller.scrollTop).toBe(766);
    release();
  });

  it("slides back up to screen one when the focus goes up to the play bar, even mid-slide", () => {
    const { scroller, play, tab, release } = page();
    tab.focus();
    frame();
    frame(0);
    frame(100);
    const mid = scroller.scrollTop;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(766);
    play.focus();
    frame(); // the slide's last frame down, then the settle turns it around
    const turnedAt = scroller.scrollTop;
    expect(turnedAt).toBeGreaterThanOrEqual(mid);
    frame(0);
    expect(last(scroller)).toEqual({ top: turnedAt, behavior: "instant" });
    frame(PAGE_SLIDE_MS / 2);
    expect(scroller.scrollTop).toBeLessThan(turnedAt);
    runSlide();
    expect(scroller.scrollTop).toBe(0);
    release();
  });

  it("overwrites a scroll of Steam's that lands mid-slide with the slide's next frame", () => {
    const { scroller, tab, release } = page();
    tab.focus();
    frame();
    frame(0);
    frame(50);
    scroller.scrollTop = 500;
    scrolled(scroller);
    frame(50);
    expect(scroller.scrollTop).toBe(Math.round(766 * pageSlideEase(100 / PAGE_SLIDE_MS)));
    runSlide();
    expect(scroller.scrollTop).toBe(766);
    release();
  });

  it("puts the page on its screen at once if a slide has not ended by the deadline", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { scroller, tab, release } = page();
    tab.focus();
    frame(); // the slide starts; its frames are then held back
    vi.advanceTimersByTime(GLIDE_DEADLINE_MS - 1);
    expect(scroller.scrollTop).toBe(0);
    vi.advanceTimersByTime(1);
    expect(last(scroller)).toEqual({ top: 766, behavior: "instant" });
    expect(scroller.scrollTop).toBe(766);
    expect(frames.size).toBe(0);
    release();
  });

  it("stops a running slide when released", () => {
    const { scroller, tab, release } = page();
    tab.focus();
    frame();
    frame(0);
    release();
    expect(frames.size).toBe(0);
    expect(scroller.scrollTop).toBe(0);
  });

  it("jumps instead of sliding when the user asked for reduced motion", () => {
    const { scroller, play, tab, release } = page({ reduced: true });
    tab.focus();
    frame();
    expect(calls(scroller)).toEqual([{ top: 766, behavior: "instant" }]);
    play.focus();
    frame();
    expect(last(scroller)).toEqual({ top: 0, behavior: "instant" });
    release();
  });

  it("puts the page back on screen two at once when Steam leaves it part-way while the focus stays there", () => {
    // 114753: the focus on the Game Info panel, the page resting at 642 with the
    // play bar over Core's top bar.
    const { scroller, items, release } = page();
    items[0]!.focus();
    runSlide();
    items[1]!.focus();
    scroller.scrollTop = 642;
    scrolled(scroller);
    expect(scroller.scrollTop).toBe(766);
    expect(last(scroller)).toEqual({ top: 766, behavior: "instant" });
    release();
  });

  it("puts the page back on screen one at once when anything scrolls it while the focus is on the play bar", () => {
    const { scroller, play, release } = page();
    play.focus();
    scroller.scrollTop = 487;
    scrolled(scroller);
    expect(scroller.scrollTop).toBe(0);
    expect(calls(scroller)).toEqual([{ top: 0, behavior: "instant" }]);
    release();
  });

  it("leaves the scroll alone while the focus is elsewhere, and on a scroll of the tab content", () => {
    const { scroller, content, release } = page();
    scroller.scrollTop = 300;
    scrolled(scroller);
    expect(scroller.scrollTo).not.toHaveBeenCalled();
    scrolled(content);
    expect(scroller.scrollTop).toBe(300);
    release();
  });

  it("stops holding the page once released", () => {
    const { scroller, play, release } = page();
    play.focus();
    release();
    scroller.scrollTop = 300;
    scrolled(scroller);
    expect(scroller.scrollTop).toBe(300);
  });

  it("keeps a D-pad move inside the tab content in that scroller's view, never moving the page", () => {
    const { scroller, content, items, release } = page();
    items[0]!.focus();
    runSlide();
    const before = calls(scroller).length;
    // The third panel's bottom (98 + 940 = 1038) sits under the footer: the
    // content scrolls by the least amount that clears it (56px inset).
    items[2]!.focus();
    expect(content.scrollTop).toBe(1038 - (758 - 56));
    frame();
    expect(content.scrollTop).toBe(336);
    expect(scroller.scrollTop).toBe(766);
    expect(calls(scroller).length).toBe(before);
    // Back up to the first: its top comes back 16px under the content's top.
    items[0]!.focus();
    expect(content.scrollTop).toBe(0);
    release();
  });

  it("goes back to screen one with focus on the play button (Y), sliding", () => {
    const { scroller, below, play, items, release } = page();
    items[0]!.focus();
    runSlide();
    scrollToScreenOne(below);
    expect(document.activeElement).toBe(play);
    runSlide();
    expect(scroller.scrollTop).toBe(0);
    release();
  });

  it("slides screen two up with the focus on the opened tab for the play bar's Save sync button", () => {
    const { scroller, play, tab, release } = page();
    tab.dataset.tabId = "stuff";
    play.focus();
    openScreenTwoTab(play, "stuff");
    expect(document.activeElement).toBe(tab);
    runSlide();
    expect(scroller.scrollTop).toBe(766);
    release();
  });

  it("Up from the tab row returns to the play bar control the focus came down from, and slides back", () => {
    const { scroller, bar, tab, release } = page();
    const cog = document.createElement("button");
    cog.className = "romm-native-menu-btn";
    bar.appendChild(cog);
    // Nothing remembered yet: the play bar's own entry rule decides.
    expect(returnToPlayBar(tab)).toBe(false);
    cog.focus();
    tab.focus();
    runSlide();
    expect(returnToPlayBar(tab)).toBe(true);
    expect(document.activeElement).toBe(cog);
    runSlide();
    expect(scroller.scrollTop).toBe(0);
    // A control that left the page is not focused.
    tab.focus();
    cog.remove();
    expect(returnToPlayBar(tab)).toBe(false);
    expect(document.activeElement).toBe(tab);
    release();
  });

  it("forgets the play bar's focus once the hold is released", () => {
    const { play, tab, release } = page();
    play.focus();
    tab.focus();
    release();
    expect(returnToPlayBar(tab)).toBe(false);
    expect(document.activeElement).toBe(tab);
  });

  it("jumps where no hold moves the page", () => {
    const { scroller, play, below } = page({ held: false });
    scrollToScreenTwo(play);
    expect(scroller.scrollTop).toBe(766);
    scrollToScreenOne(below);
    expect(scroller.scrollTop).toBe(0);
  });

  it("does nothing outside a Core page", () => {
    const leaf = makeElement({});
    chain(leaf);
    expect(() => {
      scrollToScreenTwo(leaf);
      scrollToScreenOne(leaf);
    }).not.toThrow();
  });
});

describe("keepInView", () => {
  function box(top: number, height: number): HTMLElement {
    const el = document.createElement("div");
    el.getBoundingClientRect = () => ({ top, height, bottom: top + height }) as DOMRect;
    return el;
  }

  it("leaves an element already in view where it is", () => {
    const scroller = box(100, 600);
    scroller.scrollTop = 50;
    keepInView(scroller, box(200, 100));
    expect(scroller.scrollTop).toBe(50);
  });

  it("shows the top of an element taller than the view", () => {
    const scroller = box(100, 600);
    scroller.scrollTop = 0;
    keepInView(scroller, box(500, 1000));
    expect(scroller.scrollTop).toBe(500 - 116);
  });

  it("never scrolls above the top", () => {
    const scroller = box(100, 600);
    scroller.scrollTop = 10;
    keepInView(scroller, box(0, 50));
    expect(scroller.scrollTop).toBe(0);
  });
});
