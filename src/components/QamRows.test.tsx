import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { QamPrimary, QamRow } from "./QamRows";
import { QAM_CSS } from "../utils/qamStyles";

vi.mock("@decky/ui", async () => (await import("../test-utils/collectorUiMock")).collectorUiMock());
vi.mock("../utils/nativePress", () => ({
  pressOnce:
    <A extends unknown[]>(fn: (...args: A) => unknown) =>
    (...args: A) =>
      fn(...args),
}));

describe("QamRow", () => {
  it("draws the label on the left and the value on the right; a read-only row cannot be pressed", () => {
    const { container } = render(<QamRow label="Last sync" value="2 min ago" />);
    const row = container.querySelector(".romm-qam-row")!;
    expect(row.querySelector(".romm-qam-row-label")!.textContent).toBe("Last sync");
    expect(row.querySelector(".romm-qam-row-value")!.textContent).toBe("2 min ago");
    expect(row.getAttribute("role")).toBeNull();
    expect(row.querySelector(".romm-qam-row-chevron")).toBeNull();
  });

  it("a row that opens a page shows a chevron and presses, but not while disabled", () => {
    const onPress = vi.fn();
    const { container, rerender } = render(<QamRow label="Settings" onPress={onPress} />);
    const row = container.querySelector<HTMLElement>(".romm-qam-row")!;
    expect(row.querySelector(".romm-qam-row-chevron")).not.toBeNull();
    row.click();
    expect(onPress).toHaveBeenCalledTimes(1);
    rerender(<QamRow label="Force Full Sync" quiet onPress={onPress} disabled />);
    const quiet = container.querySelector<HTMLElement>(".romm-qam-row")!;
    expect(quiet.classList.contains("romm-qam-row-quiet")).toBe(true);
    quiet.click();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("QamPrimary", () => {
  it("presses unless disabled and carries its hint under the button", () => {
    const onPress = vi.fn();
    const { container, rerender } = render(<QamPrimary label="Sync Library" onPress={onPress} note="12 games" />);
    container.querySelector<HTMLElement>(".romm-qam-primary")!.click();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".romm-qam-primary-note")!.textContent).toBe("12 games");
    rerender(<QamPrimary label="Sync Library" onPress={onPress} disabled />);
    container.querySelector<HTMLElement>(".romm-qam-primary")!.click();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("QAM_CSS", () => {
  it("is Core's Option B: hairline rows, the plate and left bar on focus, a crimson primary with the white line", () => {
    expect(QAM_CSS).toMatch(
      /\.romm-qam-row\{[^}]*border-bottom:1px solid rgba\(255, 255, 255, 0\.08\)[^}]*background:transparent/,
    );
    const focus = /\.romm-qam-row:is\(\.gpfocus,:focus-visible\)\{([^}]*)\}/.exec(QAM_CSS)?.[1] ?? "";
    expect(focus).toContain("background-color: #4B545D !important");
    expect(focus).toContain("#E0314A");
    expect(QAM_CSS).toMatch(/\.romm-qam-primary\{[^}]*background:#2A2F36/);
    expect(QAM_CSS).toMatch(/\.romm-qam-primary:is\(\.gpfocus,:focus-visible\)\{background:#E0314A/);
    expect(QAM_CSS).toMatch(/::after\{[^}]*width:28px;height:3px;[^}]*background:#FFFFFF/);
    expect(QAM_CSS).not.toMatch(/0 0 0 \dpx/);
  });
});
