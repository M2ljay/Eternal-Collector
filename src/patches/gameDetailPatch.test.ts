import { describe, it, expect, vi, afterEach } from "vitest";

// The insertion point must be found by class (class map current) and, when the
// class map lags the Steam build, by the native overview panel's props.
const tree = (innerClass: string, panelClass: string) => {
  const overview = {
    props: { className: panelClass, children: { props: { details: {}, overview: { appid: 7 }, bFastRender: true } } },
  };
  const inner = { props: { className: innerClass, children: [{ props: {} }, overview] } };
  return { inner, root: { props: { children: { props: { children: [inner] } } } } };
};

function findInReactTree(node: unknown, filter: (x: unknown) => boolean, seen = new Set<unknown>()): unknown {
  if (node === null || typeof node !== "object" || seen.has(node)) return undefined;
  seen.add(node);
  if (filter(node)) return node;
  for (const child of Object.values(node)) {
    const found = findInReactTree(child, filter, seen);
    if (found) return found;
  }
  return undefined;
}

async function loadWith(appDetailsClasses: Record<string, string> | undefined) {
  vi.resetModules();
  vi.doMock("@decky/ui", () => ({ findInReactTree, afterPatch: vi.fn(), createReactTreePatcher: vi.fn() }));
  vi.doMock("../utils/deckyUiInternals", () => ({
    appDetailsClasses,
    playSectionClasses: undefined,
    basicAppDetailsSectionStylerClasses: undefined,
    missingDeckyUiLookups: () => [],
  }));
  vi.doMock("../api/backend", () => ({ debugLog: vi.fn().mockResolvedValue(undefined), logWarn: vi.fn() }));
  vi.doMock("../components/RomMPlaySection", () => ({ RomMPlaySection: () => null }));
  vi.doMock("../components/RomMGameInfoPanel", () => ({ RomMGameInfoPanel: () => null }));
  return import("./gameDetailPatch");
}

describe("gameDetailPatch insertion point", () => {
  afterEach(() => {
    for (const id of [
      "@decky/ui",
      "../utils/deckyUiInternals",
      "../api/backend",
      "../components/RomMPlaySection",
      "../components/RomMGameInfoPanel",
    ])
      vi.doUnmock(id);
  });

  it("finds InnerContainer by its class-map class", async () => {
    const m = await loadWith({ InnerContainer: "ic", AppDetailsOverviewPanel: "mapped" });
    const { inner, root } = tree("x ic", "native");
    expect(m.findInsertionPoint(root)).toBe(inner);
    expect(m.overviewPanelClass(inner.props.children, 1)).toBe("mapped");
  });

  it("falls back to the native overview panel when the class map lags the Steam build", async () => {
    const m = await loadWith({ InnerContainer: "stale", AppDetailsOverviewPanel: "" });
    const { inner, root } = tree("renamed", "native-panel");
    expect(m.findInsertionPoint(root)).toBe(inner);
    expect(m.overviewPanelClass(inner.props.children, m.findNativeOverviewIndex(inner.props.children))).toBe(
      "native-panel",
    );
  });

  it("works with no class map at all and finds nothing in an unrelated tree", async () => {
    const m = await loadWith(undefined);
    const { inner, root } = tree("renamed", "native-panel");
    expect(m.findInsertionPoint(root)).toBe(inner);
    expect(m.findInsertionPoint({ props: { children: [{ props: {} }] } })).toBeUndefined();
    expect(m.overviewPanelClass([{ props: {} }], -1)).toBe("");
  });
});

describe("rommPageWrapper", () => {
  afterEach(() => {
    for (const id of [
      "@decky/ui",
      "../utils/deckyUiInternals",
      "../api/backend",
      "../components/RomMPlaySection",
      "../components/RomMGameInfoPanel",
    ])
      vi.doUnmock(id);
  });

  type Wrapper = { props: { className: string; children: ({ props: { className?: string } } | null)[] } };

  it("is the game view under the Windows look; screen two (the Core page) is the info panel's", async () => {
    const { rommPageWrapper } = await loadWith(undefined);
    const wrapper = rommPageWrapper(7, "panel", true) as unknown as Wrapper;
    expect(wrapper.props.className).toBe("panel romm-game-view");
    expect(wrapper.props.children).toHaveLength(2);
  });

  it("keeps the native panel's class alone elsewhere", async () => {
    const { rommPageWrapper } = await loadWith(undefined);
    const wrapper = rommPageWrapper(7, "panel", false) as unknown as Wrapper;
    expect(wrapper.props.className).toBe("panel");
  });
});

describe("markGameViewHost (Core 3.4.25 AF1)", () => {
  afterEach(() => {
    for (const id of [
      "@decky/ui",
      "../utils/deckyUiInternals",
      "../api/backend",
      "../components/RomMPlaySection",
      "../components/RomMGameInfoPanel",
    ])
      vi.doUnmock(id);
  });

  it("adds the host mark to Steam's InnerContainer once, keeping its own classes", async () => {
    const { markGameViewHost } = await loadWith({ InnerContainer: "_1SvpjsckP9cPRxO6gCBHrw" });
    // The TV's InnerContainer on a ROM page (tour 3.4.24, json/30-game-rom.json).
    const inner = { props: { className: "_1SvpjsckP9cPRxO6gCBHrw Panel Focusable", children: [] } };
    markGameViewHost(inner);
    expect(inner.props.className).toBe("_1SvpjsckP9cPRxO6gCBHrw Panel Focusable romm-game-view-host");
    markGameViewHost(inner);
    expect(inner.props.className).toBe("_1SvpjsckP9cPRxO6gCBHrw Panel Focusable romm-game-view-host");
  });

  it("tolerates a container without a className or without props", async () => {
    const { markGameViewHost } = await loadWith(undefined);
    const bare: { props: { className?: string } } = { props: {} };
    markGameViewHost(bare);
    expect(bare.props.className).toBe("romm-game-view-host");
    expect(() => markGameViewHost(null)).not.toThrow();
    expect(() => markGameViewHost({})).not.toThrow();
  });
});
