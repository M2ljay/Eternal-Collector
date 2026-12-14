import { describe, expect, it } from "vitest";
import { cubicBezier } from "./cubicBezier";

describe("cubicBezier", () => {
  it("runs from 0 to 1, clamped outside", () => {
    const ease = cubicBezier(0.22, 1, 0.36, 1);
    expect(ease(-1)).toBe(0);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(2)).toBe(1);
    expect(ease(Number.NaN)).toBe(0);
  });

  it("is the identity for the linear curve", () => {
    const linear = cubicBezier(0, 0, 1, 1);
    for (const x of [0.1, 0.25, 0.5, 0.9]) expect(linear(x)).toBeCloseTo(x, 5);
  });

  it("matches the browser's ease (0.25, 0.1, 0.25, 1) at known points", () => {
    const ease = cubicBezier(0.25, 0.1, 0.25, 1);
    expect(ease(0.5)).toBeCloseTo(0.8024, 3);
    expect(ease(0.25)).toBeCloseTo(0.4085, 3);
  });

  it("front-loads Core's out-curve: most of the way covered by the first third", () => {
    const ease = cubicBezier(0.22, 1, 0.36, 1);
    expect(ease(1 / 3)).toBeGreaterThan(0.75);
    let previous = 0;
    for (let x = 0.05; x <= 1; x += 0.05) {
      expect(ease(x)).toBeGreaterThanOrEqual(previous);
      previous = ease(x);
    }
  });
});
