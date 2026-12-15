import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// Core 3.4.25 (AF1, tour 3.4.24): a relational selector in a stylesheet injected into Big Picture re-ran on every DOM
// change and cost Steam's Library long tasks (466 ms/s in Core's style A/B step); Core replaced all of its own with
// marks it writes itself, and the tour reported The Collector's six. No source file The Collector ships may carry one,
// comments included (a commented rule can be uncommented, and the tour's scan reads the sheets' text). The pattern is
// built so this file does not match itself.
const RELATIONAL = new RegExp(":" + "has\\(");
const SRC = join(__dirname);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("no relational selector anywhere The Collector injects", () => {
  it("no shipped source file under src/ holds one", () => {
    const files = sources(SRC);
    expect(files.length).toBeGreaterThan(50);
    const offenders = files.filter((file) => RELATIONAL.test(readFileSync(file, "utf8"))).map((f) => relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it("no shipped source file under src/ holds a class-substring selector (Core's plugin kit: none in an injected sheet)", () => {
    const substring = new RegExp("\\[class" + "[*^$~|]?=");
    const offenders = sources(SRC)
      .filter((file) => substring.test(readFileSync(file, "utf8")))
      .map((f) => relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it("no file under src/ names the banned metal or paints Steam's blue", () => {
    const banned = new RegExp("g" + "old", "i");
    const steamBlue = new RegExp(["#1a9fff", "#1a44c2", "#67c1f5", "#66c0f4"].join("|"), "i");
    const all = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return all(path);
        return /\.(ts|tsx|css)$/.test(name) ? [path] : [];
      });
    const files = all(SRC).filter((f) => !f.endsWith("noRelationalSelectors.test.ts"));
    const offenders = files
      .filter((file) => {
        const text = readFileSync(file, "utf8");
        return banned.test(text) || (!/\.test\.tsx?$/.test(file) && steamBlue.test(text));
      })
      .map((f) => relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it("the console page's stylesheet holds none", async () => {
    const { COLLECTOR_CSS } = await import("./components/collector/collectorStyles");
    expect(COLLECTOR_CSS).not.toMatch(RELATIONAL);
  });

  it("the ROM page's stylesheet reaches Steam's header through the host mark, with the TV's class names", async () => {
    // The class names of the 3.4.24 tour (json/30-game-rom.json): the game view `div._1_cYNJSvS6IXs9vLTEYjy5.romm-game-view`
    // is a direct child of InnerContainer `div._1SvpjsckP9cPRxO6gCBHrw.Panel.Focusable`; NZMJ6g2iVnFsOOp-lDmIP is the
    // header (core-ui-snapshot-20261208-042510.json, surface game-hero) and _1IX7FPSY9Jb82KhBVBSkZa one of its parts
    // (the tour's hasRule listing).
    vi.resetModules();
    vi.doMock("./utils/deckyUiInternals", () => ({
      appDetailsClasses: { InnerContainer: "_1SvpjsckP9cPRxO6gCBHrw" },
      appDetailsHeaderClasses: { TopCapsule: "NZMJ6g2iVnFsOOp-lDmIP", ImgSrc: "_1IX7FPSY9Jb82KhBVBSkZa" },
      findSP: () => undefined,
    }));
    try {
      const { corePageCss, GAME_VIEW_HOST_CLASS } = await import("./utils/corePageStyles");
      const css = corePageCss();
      expect(css).not.toMatch(RELATIONAL);
      expect(GAME_VIEW_HOST_CLASS).toBe("romm-game-view-host");
      expect(css).toContain("._1SvpjsckP9cPRxO6gCBHrw.romm-game-view-host { background: #000000 !important; }");
      expect(css).toContain("._1SvpjsckP9cPRxO6gCBHrw.romm-game-view-host .NZMJ6g2iVnFsOOp-lDmIP { height:");
      expect(css).toContain(
        "._1SvpjsckP9cPRxO6gCBHrw.romm-game-view-host ._1IX7FPSY9Jb82KhBVBSkZa { object-fit: cover",
      );
    } finally {
      vi.doUnmock("./utils/deckyUiInternals");
      vi.resetModules();
    }
  });

  it("without the class map the mark alone still finds Steam's container", async () => {
    vi.resetModules();
    vi.doMock("./utils/deckyUiInternals", () => ({
      appDetailsClasses: undefined,
      appDetailsHeaderClasses: undefined,
      findSP: () => undefined,
    }));
    try {
      const { corePageCss } = await import("./utils/corePageStyles");
      expect(corePageCss()).toContain(".romm-game-view-host { background: #000000 !important; }");
    } finally {
      vi.doUnmock("./utils/deckyUiInternals");
      vi.resetModules();
    }
  });
});
