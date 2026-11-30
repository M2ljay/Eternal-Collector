// Which pane each tab holds is decided by the panel and asserted there
// (RomMGameInfoPanel.test.tsx). What this file exists for are the contracts
// that end at this component's own edge: the tabs and their order (a Steam game
// page's), which button carries the active marking, and that a press reports
// the tab id rather than acting on it.

import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { GamepadButton } from "@decky/ui";
import { PanelTabBar, tabSwitchHandler } from "./PanelTabBar";

describe("PanelTabBar", () => {
  it("reports the pressed tab's id", () => {
    const onSelect = vi.fn();
    const { getByText } = render(<PanelTabBar activeTab="activity" onSelect={onSelect} />);
    fireEvent.click(getByText("Your stuff"));
    expect(onSelect).toHaveBeenCalledWith("stuff");
  });

  it("marks the active tab and only the active tab", () => {
    const { getByText } = render(<PanelTabBar activeTab="gameinfo" onSelect={vi.fn()} />);
    expect(getByText("Game Info").closest("button")?.className).toContain("romm-tab-active");
    expect(getByText("Activity").closest("button")?.className).not.toContain("romm-tab-active");
  });

  it("shows Steam's four tabs in Steam's order and words, for every ROM", () => {
    const { getAllByRole } = render(<PanelTabBar activeTab="activity" onSelect={vi.fn()} />);
    expect(getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Activity",
      "Your stuff",
      "Community",
      "Game Info",
    ]);
  });

  it("puts extension tabs after Game Info whatever their order, ordered among themselves", () => {
    const onSelect = vi.fn();
    const { getAllByRole, getByText } = render(
      <PanelTabBar
        activeTab="activity"
        extensionTabs={[
          { id: "ext:late", label: "Late", order: 100 },
          { id: "ext:forge.mods", label: "Mods", order: 25 },
        ]}
        onSelect={onSelect}
      />,
    );
    expect(getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Activity",
      "Your stuff",
      "Community",
      "Game Info",
      "Mods",
      "Late",
    ]);
    fireEvent.click(getByText("Mods"));
    expect(onSelect).toHaveBeenCalledWith("ext:forge.mods");
  });
});

describe("tabSwitchHandler (LB / RB)", () => {
  const ids = ["activity", "stuff", "community", "gameinfo", "ext:forge.mods"];
  const press = (button: number, active: string, is_repeat = false) => {
    const onSelect = vi.fn();
    tabSwitchHandler(ids, active, onSelect)({ detail: { button, is_repeat } } as never);
    return onSelect;
  };

  it("RB opens the next tab and LB the one before, extension tabs included", () => {
    expect(press(GamepadButton.BUMPER_RIGHT, "activity")).toHaveBeenCalledWith("stuff");
    expect(press(GamepadButton.BUMPER_RIGHT, "gameinfo")).toHaveBeenCalledWith("ext:forge.mods");
    expect(press(GamepadButton.BUMPER_LEFT, "community")).toHaveBeenCalledWith("stuff");
  });

  it("stops at either end, as Steam's tabbed page does", () => {
    expect(press(GamepadButton.BUMPER_LEFT, "activity")).not.toHaveBeenCalled();
    expect(press(GamepadButton.BUMPER_RIGHT, "ext:forge.mods")).not.toHaveBeenCalled();
  });

  it("ignores a held bumper's repeats and every other button", () => {
    expect(press(GamepadButton.BUMPER_RIGHT, "activity", true)).not.toHaveBeenCalled();
    expect(press(GamepadButton.OK, "activity")).not.toHaveBeenCalled();
  });
});
