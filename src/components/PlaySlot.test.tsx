import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { PlaySlot } from "./PlaySlot";

vi.mock("@decky/ui", async () => (await import("../test-utils/collectorUiMock")).collectorUiMock());
// nativeLook reads Steam's class maps at import; only its press debounce is used here.
vi.mock("../utils/nativeLook", () => ({
  pressOnce:
    <A extends unknown[]>(fn: (...args: A) => unknown) =>
    (...args: A) =>
      fn(...args),
}));

describe("PlaySlot", () => {
  it("presses the main part, and not when it is disabled", () => {
    const onPress = vi.fn();
    const { container, rerender } = render(
      <PlaySlot state="conflict" labels={[{ text: "Conflict" }]} onPress={onPress} />,
    );
    container.querySelector<HTMLElement>(".romm-play-slot-main")!.click();
    expect(onPress).toHaveBeenCalledTimes(1);

    const blocked = vi.fn();
    rerender(<PlaySlot state="downloading" labels={[{ text: "8%" }]} onPress={blocked} disabled />);
    container.querySelector<HTMLElement>(".romm-play-slot-main")!.click();
    expect(blocked).not.toHaveBeenCalled();
  });

  it("hands the menu part's press its event, so the menu opens at the part", () => {
    let anchor: EventTarget | null = null;
    const onPress = vi.fn((e: Event) => {
      anchor = e.currentTarget;
    });
    const { getByLabelText } = render(
      <PlaySlot
        state="downloading"
        labels={[{ text: "8%" }]}
        disabled
        menu={{ kind: "chevron", label: "Download actions", onPress }}
      />,
    );
    const part = getByLabelText("Download actions");
    part.click();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(anchor).toBe(part);
  });

  it("draws the busy part as plain content: nothing to press or focus", () => {
    const { container } = render(
      <PlaySlot state="extracting" labels={[{ text: "45%" }]} disabled menu={{ kind: "busy", label: "Extracting" }} />,
    );
    const busy = container.querySelector(".romm-play-slot-menu-busy")!;
    expect(busy.getAttribute("role")).toBeNull();
    expect(busy.querySelector(".romm-play-slot-throbber")).not.toBeNull();
  });

  it("picks the first label that fits the room the menu part leaves", () => {
    const labels = [{ text: "300 / 1000 B" }, { text: "30%" }];
    const { container, rerender } = render(<PlaySlot state="downloading" labels={labels} />);
    expect(container.querySelector(".romm-play-slot-label")!.textContent).toBe("300 / 1000 B");
    rerender(
      <PlaySlot
        state="downloading"
        labels={labels}
        menu={{ kind: "cancel", label: "Cancel download", onPress: vi.fn() }}
      />,
    );
    expect(container.querySelector(".romm-play-slot-label")!.textContent).toBe("30%");
  });

  it("draws the fill only for progress, clamped to the slot", () => {
    const { container, rerender } = render(<PlaySlot state="ready" labels={[{ text: "Ready!" }]} />);
    expect(container.querySelector(".romm-play-slot-fill")).toBeNull();
    rerender(<PlaySlot state="downloading" labels={[{ text: "100%" }]} progress={1.4} />);
    expect(container.querySelector<HTMLElement>(".romm-play-slot-fill")!.style.width).toBe("100%");
  });

  it("draws a stop button beside the slot, outside its 126px, and presses it unless a stop is in flight", () => {
    const onStop = vi.fn();
    const { container, rerender } = render(
      <PlaySlot state="running" labels={[{ text: "Resume" }]} primary stop={{ label: "Stop game", onPress: onStop }} />,
    );
    const group = container.querySelector(".romm-play-group")!;
    const slot = group.querySelector(".romm-play-slot")!;
    const stop = group.querySelector<HTMLElement>(".romm-play-stop")!;
    expect(slot.contains(stop)).toBe(false);
    expect(slot.querySelector(".romm-play-slot-main")!.classList.contains("romm-play-slot-primary")).toBe(true);
    stop.click();
    expect(onStop).toHaveBeenCalledTimes(1);

    rerender(
      <PlaySlot
        state="running"
        labels={[{ text: "Resume" }]}
        primary
        stop={{ label: "Stopping...", onPress: onStop, busy: true }}
      />,
    );
    const busy = container.querySelector<HTMLElement>(".romm-play-stop")!;
    expect(busy.classList.contains("romm-play-stop-busy")).toBe(true);
    expect(busy.querySelector(".romm-play-slot-throbber")).not.toBeNull();
    busy.click();
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("without a stop button the slot is the outermost element (no group)", () => {
    const { container } = render(<PlaySlot state="ready" labels={[{ text: "Ready!" }]} disabled />);
    expect(container.querySelector(".romm-play-group")).toBeNull();
    expect(container.firstElementChild!.classList.contains("romm-play-slot")).toBe(true);
  });
});
