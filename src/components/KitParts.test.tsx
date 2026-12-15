import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { toaster } from "@decky/api";
import { createElement } from "react";
import { KitButtonItem, KitField, KitStyle, KitToggleField } from "./KitParts";
import { QamRow, QamStyles } from "./QamRows";
import { showToast } from "../utils/toast";

type Props = Record<string, unknown>;

/** A stand-in for Core's kit: each component draws a marked element carrying its props as text. */
function installKit(features = ["row", "toggle", "plate", "section", "hint", "page", "toast"]) {
  const toast = vi.fn(() => true);
  const kit = {
    version: 1,
    name: "Eternal Kit",
    colors: { crimson: "#E0314A" },
    css: ".eternal-kit-row{color:#fff}",
    focusCss: (kind: string) => (kind === "row" ? "background:#4B545D;box-shadow:none" : ""),
    toast,
    has: (feature: string) => features.includes(feature),
    components: {
      Row: (p: Props) =>
        createElement(
          "div",
          {
            "data-kit": "row",
            "data-label": p.label,
            "data-value": p.value,
            "data-description": p.description,
            "data-disabled": p.disabled ? "true" : undefined,
            onClick: p.onActivate,
          },
          String(p.label),
        ),
      Toggle: (p: Props) =>
        createElement(
          "div",
          {
            "data-kit": "toggle",
            "data-label": p.label,
            "aria-checked": String(p.checked),
            role: "switch",
            onClick: () => (p.onChange as (c: boolean) => void)(!p.checked),
          },
          String(p.label),
        ),
      Plate: (p: Props) => createElement("div", { "data-kit": "plate" }, p.children as never),
    },
  };
  (globalThis as Record<string, unknown>).__eternalKit = kit;
  return kit;
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).__eternalKit;
  delete (globalThis as Record<string, unknown>).__eternalKit2;
  vi.mocked(toaster.toast).mockReset();
});

describe("KitToggleField", () => {
  it("draws Core's switch from the kit and hands its change back", () => {
    installKit();
    const onChange = vi.fn();
    const { container } = render(<KitToggleField label="Skip Preview" checked={false} onChange={onChange} />);
    const toggle = container.querySelector('[data-kit="toggle"]')!;
    expect(toggle.getAttribute("data-label")).toBe("Skip Preview");
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("keeps Steam's ToggleField without the kit", () => {
    const { container } = render(<KitToggleField label="Skip Preview" checked={false} onChange={vi.fn()} />);
    expect(container.querySelector("[data-kit]")).toBeNull();
  });

  it("keeps Steam's ToggleField when the label is not text", () => {
    installKit();
    const { container } = render(<KitToggleField label={<b>Bold</b>} checked={false} onChange={vi.fn()} />);
    expect(container.querySelector('[data-kit="toggle"]')).toBeNull();
  });
});

describe("KitButtonItem", () => {
  it("draws a kit row labelled with the button's text and runs its handler", () => {
    installKit();
    const onClick = vi.fn();
    const { container } = render(
      <KitButtonItem layout="below" description="Starts over" onClick={() => onClick()}>
        Force Full Sync
      </KitButtonItem>,
    );
    const row = container.querySelector('[data-kit="row"]')!;
    expect(row.getAttribute("data-label")).toBe("Force Full Sync");
    expect(row.getAttribute("data-description")).toBe("Starts over");
    fireEvent.click(row);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("keeps Steam's button for a handler that reads the click event", () => {
    installKit();
    const { container } = render(
      <KitButtonItem layout="below" onClick={(e: MouseEvent) => e.preventDefault()}>
        Menu
      </KitButtonItem>,
    );
    expect(container.querySelector('[data-kit="row"]')).toBeNull();
    expect(screen.getByText("Menu").tagName).toBe("BUTTON");
  });

  it("wraps the row so a focus handler still fires", () => {
    installKit();
    const onFocus = vi.fn();
    const { container } = render(
      <KitButtonItem layout="below" onClick={() => {}} {...({ onFocus } as object)}>
        Back
      </KitButtonItem>,
    );
    fireEvent.focus(container.querySelector('[data-kit="row"]')!);
    expect(onFocus).toHaveBeenCalled();
  });
});

describe("KitField", () => {
  it("draws a read-only kit row with the value on the right", () => {
    installKit();
    const { container } = render(<KitField label="Last sync">2 hours ago</KitField>);
    const row = container.querySelector('[data-kit="row"]')!;
    expect(row.getAttribute("data-label")).toBe("Last sync");
    expect(row.getAttribute("data-value")).toBe("2 hours ago");
  });

  it("keeps Steam's Field for markup children or props the kit row does not carry", () => {
    installKit();
    const a = render(
      <KitField label="Status">
        <span>busy</span>
      </KitField>,
    );
    expect(a.container.querySelector('[data-kit="row"]')).toBeNull();
    const b = render(<KitField label="Status" {...({ style: { color: "red" } } as object)} />);
    expect(b.container.querySelector('[data-kit="row"]')).toBeNull();
  });
});

describe("QamRow on the kit", () => {
  it("is the kit's row when the label, value and note are text", () => {
    installKit();
    const onPress = vi.fn();
    const { container } = render(<QamRow label="Library" value="12 games" note="Synced" onPress={onPress} />);
    const row = container.querySelector('[data-kit="row"]')!;
    expect(row.getAttribute("data-value")).toBe("12 games");
    expect(row.getAttribute("data-description")).toBe("Synced");
    fireEvent.click(row);
    expect(onPress).toHaveBeenCalledOnce();
  });

  it("keeps its own row for markup and takes the kit's focus rule in the panel sheet", () => {
    installKit();
    const { container } = render(
      <>
        <QamStyles />
        <QamRow label="Connection" value={<span>Online</span>} />
      </>,
    );
    expect(container.querySelector(".romm-qam-row")).not.toBeNull();
    const css = container.querySelector("style")!.textContent!;
    expect(css).toContain(".romm-qam-row:is(.gpfocus,:focus-visible){background:#4B545D;box-shadow:none}");
  });
});

describe("KitStyle", () => {
  it("renders the kit's stylesheet, and nothing without the kit", () => {
    const empty = render(<KitStyle />);
    expect(empty.container.querySelector("style")).toBeNull();
    installKit();
    const drawn = render(<KitStyle />);
    expect(drawn.container.querySelector("style")!.textContent).toBe(".eternal-kit-row{color:#fff}");
  });
});

describe("showToast on the kit", () => {
  it("goes through Core's toaster with subtext joined and the duration carried", () => {
    const kit = installKit();
    expect(showToast("12 added.", { subtext: "Restart Steam.", duration: 8000 })).toBeUndefined();
    expect(kit.toast).toHaveBeenCalledWith(
      { body: "12 added. Restart Steam.", kind: "core", durationMs: 8000 },
      "The Collector",
    );
    expect(toaster.toast).not.toHaveBeenCalled();
  });

  it("keeps Steam's toaster for a toast the kit cannot carry or refuses", () => {
    const kit = installKit();
    showToast("Version 2 is available. Tap to install.", { onClick: vi.fn() });
    expect(kit.toast).not.toHaveBeenCalled();
    expect(toaster.toast).toHaveBeenCalledTimes(1);
    kit.toast.mockReturnValue(false);
    showToast("Fifth toast");
    expect(toaster.toast).toHaveBeenCalledTimes(2);
  });

  it("never shows a raw error", () => {
    const kit = installKit();
    showToast("TypeError: Cannot read properties of undefined");
    expect(kit.toast).toHaveBeenCalledWith({ body: "Something went wrong. Try again.", kind: "core" }, "The Collector");
  });
});
