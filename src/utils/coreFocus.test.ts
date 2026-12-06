import { describe, expect, it } from "vitest";
import { DEFAULT_FOCUS, focusCss, focusRing, focusStyle, primaryFocusCss } from "./coreFocus";

describe("focusStyle", () => {
  it("is Core 3.4.10's standard when Core publishes nothing", () => {
    expect(focusStyle(undefined)).toBe(DEFAULT_FOCUS);
    expect(DEFAULT_FOCUS).toEqual({
      fill: "#4B545D",
      bar: "#E0314A",
      text: "#FFFFFF",
      row: { barWidthPx: 3, insetPx: 6, endPx: 8 },
      under: { heightPx: 3, bottomPx: 4, insetPx: 10 },
      tile: { ringGapPx: 2, ringWidthPx: 3 },
    });
  });

  it("takes Core's values, each checked; an odd one keeps its default", () => {
    const style = focusStyle({
      fill: "#505A64",
      bar: "red; } body { display: none",
      row: { barWidthPx: 4, insetPx: -1, endPx: "8" },
      under: null,
    });
    expect(style.fill).toBe("#505A64");
    expect(style.bar).toBe(DEFAULT_FOCUS.bar);
    expect(style.row).toEqual({ barWidthPx: 4, insetPx: 6, endPx: 8 });
    expect(style.under).toEqual(DEFAULT_FOCUS.under);
  });
});

describe("focusCss", () => {
  it("row: the grey fill and a crimson bar inside the left edge, nothing else", () => {
    const css = focusCss("row");
    expect(css).toContain("background-color: #4B545D !important");
    expect(css).toContain("background-size: 100% 100%, 100% 100%, 3px calc(100% - 19px) !important");
    expect(css).toContain("background-position: 0 0, 0 0, 6px 50% !important");
    expect(css).toContain("box-shadow: none !important");
    expect(css).toContain("transform: none !important");
    expect(css).toContain("color: #FFFFFF !important");
  });

  it("under: the same fill and a crimson line along the bottom, clear of the corners", () => {
    const css = focusCss("under");
    expect(css).toContain("background-size: 100% 100%, 100% 100%, calc(100% - 23px) 3px !important");
    expect(css).toContain("background-position: 0 0, 0 0, 50% calc(100% - 4px) !important");
    expect(css).not.toContain("inset");
  });

  it("tile: the ring after a black gap, no fill over the art", () => {
    expect(focusRing()).toBe("0 0 0 2px #000000, 0 0 0 5px #E0314A");
    const css = focusCss("tile");
    expect(css).toContain("box-shadow: 0 0 0 2px #000000, 0 0 0 5px #E0314A !important");
    expect(css).not.toContain("background");
  });

  // Core 3.4.15 queue, items 10, 12, 23: compact things take a short line, centred, inside the box.
  it("short: the same fill and a 28px crimson line, centred, 4px up from the bottom", () => {
    const css = focusCss("short");
    expect(css).toContain("background-color: #4B545D !important");
    expect(css).toContain("radial-gradient(circle at calc(50% - 12.5px) calc(100% - 5.5px), #E0314A 1.5px");
    expect(css).toContain("radial-gradient(circle at calc(50% + 12.5px) calc(100% - 5.5px), #E0314A 1.5px");
    expect(css).toContain("background-size: 100% 100%, 100% 100%, 25px 3px !important");
    expect(css).toContain("background-position: 0 0, 0 0, 50% calc(100% - 4px) !important");
    expect(css).not.toContain("calc(100% - 23px)");
  });

  it("primary: a crimson button keeps its fill and takes a short white line", () => {
    const css = primaryFocusCss("#D7263D");
    expect(css).toContain("background-color: #D7263D !important");
    expect(css).toContain("linear-gradient(#FFFFFF, #FFFFFF)");
    expect(css).toContain("background-size: 100% 100%, 100% 100%, 25px 3px !important");
    expect(css).not.toContain("#E0314A");
  });
});
