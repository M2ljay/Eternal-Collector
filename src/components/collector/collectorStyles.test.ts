import { describe, it, expect } from "vitest";
import { COLLECTOR_CSS, COVER_FOCUS, STRIP } from "./collectorStyles";

describe("COLLECTOR_CSS (AA4)", () => {
  it("focuses a case with Core's cover focus: lift and growth, the crimson line inside the art, no ring or plate", () => {
    expect(COLLECTOR_CSS).toContain(`transform:translate3d(0,-${COVER_FOCUS.liftPx}px,0) scale(${COVER_FOCUS.scale})`);
    const line = /\.tc-case__shell::after\{([^}]*)\}/.exec(COLLECTOR_CSS)?.[1] ?? "";
    expect(line).toContain("width:28px");
    expect(line).toContain("height:3px");
    expect(line).toContain("bottom:4px");
    expect(line).toContain("background:#E0314A");
    // No ring, no gunmetal plate behind a focused case.
    expect(COLLECTOR_CSS).not.toMatch(/0 0 0 \dpx/);
    const focused =
      /\.tc-case\.tc-focus,\.tc-case\.gpfocus,\.tc-case:focus-visible\{([^}]*)\}/.exec(COLLECTOR_CSS)?.[1] ?? "";
    expect(focused).toContain("background:transparent");
    expect(focused).toContain("box-shadow:none");
    expect(COLLECTOR_CSS).toContain("prefers-reduced-motion");
  });

  it("draws the count in caps with tabular figures in a strip of one fixed height", () => {
    const count = /\.tc-page__count\{([^}]*)\}/.exec(COLLECTOR_CSS)?.[1] ?? "";
    expect(count).toContain("text-transform:uppercase");
    expect(count).toContain("font-variant-numeric:tabular-nums");
    expect(COLLECTOR_CSS).toMatch(new RegExp(`\\.tc-strip\\{[^}]*height:${STRIP.heightPx}px`));
  });
});
