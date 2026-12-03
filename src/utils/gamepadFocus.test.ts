import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { takeGamepadFocus, useNavNode, type NavNode } from "./gamepadFocus";

function attached(tag = "div"): HTMLElement {
  const el = document.createElement(tag);
  el.tabIndex = 0;
  document.body.appendChild(el);
  return el;
}

describe("takeGamepadFocus", () => {
  it("asks Steam's navigation node when there is one", () => {
    const el = attached();
    const node: NavNode = { TakeFocus: vi.fn(() => true) };
    expect(takeGamepadFocus(el, node)).toBe(true);
    expect(node.TakeFocus).toHaveBeenCalledTimes(1);
    expect(el.classList.contains("gpfocus")).toBe(false);
    el.remove();
  });

  it("falls back to the DOM focus when the node refuses or is missing", () => {
    const el = attached();
    expect(takeGamepadFocus(el, { TakeFocus: () => false })).toBe(true);
    expect(document.activeElement).toBe(el);
    expect(el.classList.contains("gpfocus")).toBe(true);
    el.blur();
    expect(takeGamepadFocus(el, null)).toBe(true);
    expect(document.activeElement).toBe(el);
    el.remove();
  });

  it("leaves a disconnected or disabled element alone", () => {
    const node: NavNode = { TakeFocus: vi.fn(() => true) };
    expect(takeGamepadFocus(document.createElement("div"), node)).toBe(false);
    expect(takeGamepadFocus(null, node)).toBe(false);
    const button = attached("button") as HTMLButtonElement;
    button.disabled = true;
    expect(takeGamepadFocus(button, node)).toBe(false);
    expect(node.TakeFocus).not.toHaveBeenCalled();
    button.remove();
  });
});

describe("useNavNode", () => {
  it("hands its holder over as Steam's navRef prop and keeps it across renders", () => {
    const { result, rerender } = renderHook(() => useNavNode());
    const first = result.current;
    expect(first.props).toEqual({ navRef: first.node });
    rerender();
    expect(result.current).toBe(first);
  });
});
