/**
 * Core 3.4.26 (AM3): the Core page sheet is refreshed when the plugin loads, not only when the first ROM page opens, so
 * an older version's `:has()` rules never outlive an update.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";

const sp = { document };
vi.mock("./deckyUiInternals", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./deckyUiInternals")>();
  return { ...actual, findSP: vi.fn(() => sp) };
});

import { findSP } from "./deckyUiInternals";
import { CORE_PAGE_STYLE_ID, corePageCss, PLUGIN_STYLE_IDS, refreshCorePageStylesAtLoad } from "./corePageStyles";

function addSheet(id: string, text: string): HTMLStyleElement {
  const style = document.createElement("style");
  style.id = id;
  style.textContent = text;
  document.head.appendChild(style);
  return style;
}

describe("refreshCorePageStylesAtLoad", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    vi.mocked(findSP).mockReturnValue(sp as never);
  });

  it("replaces an older version's Core page sheet with the current rules", () => {
    addSheet(CORE_PAGE_STYLE_ID, ".romm-game-view:has(.x) { color: red; }");
    refreshCorePageStylesAtLoad();
    const sheets = document.head.querySelectorAll(`style[id="${CORE_PAGE_STYLE_ID}"]`);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]!.textContent).toBe(corePageCss());
    expect(sheets[0]!.textContent).not.toContain(":has(");
  });

  it("puts the sheet in when none is there yet", () => {
    refreshCorePageStylesAtLoad();
    expect(document.getElementById(CORE_PAGE_STYLE_ID)?.textContent).toBe(corePageCss());
  });

  it("removes a second copy of the Core page sheet", () => {
    addSheet(CORE_PAGE_STYLE_ID, "a {}");
    addSheet(CORE_PAGE_STYLE_ID, ".romm-game-view:has(.x) {}");
    refreshCorePageStylesAtLoad();
    expect(document.head.querySelectorAll(`style[id="${CORE_PAGE_STYLE_ID}"]`)).toHaveLength(1);
    expect(document.head.innerHTML).not.toContain(":has(");
  });

  it("takes out the plugin's other sheets only when an older version left :has() in them", () => {
    const stale = addSheet(PLUGIN_STYLE_IDS[0], ".a:has(.b) {}");
    const current = addSheet(PLUGIN_STYLE_IDS[1], ".a .b {}");
    const foreign = addSheet("someone-elses-sheet", ".a:has(.b) {}");
    refreshCorePageStylesAtLoad();
    expect(stale.isConnected).toBe(false);
    expect(current.isConnected).toBe(true);
    expect(foreign.isConnected).toBe(true);
  });

  it("never throws without Steam's document", () => {
    vi.mocked(findSP).mockReturnValue(undefined as never);
    expect(() => refreshCorePageStylesAtLoad()).not.toThrow();
    expect(document.getElementById(CORE_PAGE_STYLE_ID)).toBeNull();
  });

  it("knows every sheet id the plugin writes", () => {
    const sources = ["styleInjector.ts", "nativeLook.tsx"]
      .map((name) => readFileSync(resolve(__dirname, name), "utf8"))
      .join("\n");
    const written = [...sources.matchAll(/"(romm-[a-z-]+)"/g)]
      .map((match) => match[1] ?? "")
      .filter((id) => /styles|native-play/.test(id));
    expect(new Set(written)).toEqual(new Set(PLUGIN_STYLE_IDS));
  });

  it("runs at plugin load, before anything else draws", () => {
    const index = readFileSync(resolve(__dirname, "../index.tsx"), "utf8");
    const call = index.indexOf("refreshCorePageStylesAtLoad();");
    expect(call).toBeGreaterThan(index.indexOf("export default definePlugin("));
    expect(call).toBeLessThan(index.indexOf("startNowPlayingPublisher();"));
  });
});
