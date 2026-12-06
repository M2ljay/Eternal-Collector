// Which pane each tab holds is decided by the panel and asserted there
// (RomMGameInfoPanel.test.tsx). What this file exists for are the contracts
// that end at this component's own edge: the tabs and their order (a Steam game
// page's), which button carries the active marking, and that a press reports
// the tab id rather than acting on it.

import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { GamepadButton, NavEntryPositionPreferences } from "@decky/ui";
import { PanelTabBar, holderHasFocus, tabNavNode, tabSwitchHandler, type TabNavNodes } from "./PanelTabBar";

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

describe("PanelTabBar under the gamepad, as Steam's tabbed page", () => {
  const gamepadFocus = (el: Element) => el.dispatchEvent(new CustomEvent("decky-gamepad-focus", { bubbles: false }));

  it("opens the tab the stick or D-pad focuses, so the focus box and the marker stay on one tab", () => {
    const onSelect = vi.fn();
    const { getByText } = render(<PanelTabBar activeTab="activity" onSelect={onSelect} />);
    gamepadFocus(getByText("Community").closest("button")!);
    expect(onSelect).toHaveBeenCalledWith("community");
  });

  it("does nothing when the open tab itself takes the focus (entering the bar, LB / RB moving the focus after it)", () => {
    const onSelect = vi.fn();
    const { getByText } = render(<PanelTabBar activeTab="community" onSelect={onSelect} />);
    gamepadFocus(getByText("Community").closest("button")!);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("is entered on the open tab, whichever side the focus comes from", () => {
    const { container, getByText } = render(
      <PanelTabBar activeTab="gameinfo" onSelect={vi.fn()} preferredFocus={true} />,
    );
    const bar = container.querySelector<HTMLElement>(".romm-tab-bar")!;
    expect(bar.dataset.navEntry).toBe(String(NavEntryPositionPreferences.PREFERRED_CHILD));
    expect(bar.dataset.flowChildren).toBe("row");
    expect(bar.dataset.preferredFocus).toBe("true");
    const preferred = Array.from(container.querySelectorAll<HTMLElement>('[data-preferred-focus="true"].romm-tab'));
    expect(preferred).toEqual([getByText("Game Info").closest("button")]);
    expect(preferred[0]!.dataset.tabId).toBe("gameinfo");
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

describe("tabSwitchHandler outside the ROM page", () => {
  const ids = ["activity", "stuff", "community"];

  function holder(withFocus: boolean, attached = true) {
    const el = document.createElement("div");
    for (const id of ids) {
      const tab = document.createElement("button");
      tab.className = "romm-tab";
      tab.dataset.tabId = id;
      el.appendChild(tab);
    }
    if (attached) document.body.appendChild(el);
    if (withFocus) el.querySelector<HTMLElement>(".romm-tab")?.focus();
    return el;
  }

  it("does nothing when the page is detached or does not hold the focus, so RB stays Steam's", () => {
    const onSelect = vi.fn();
    const handler = tabSwitchHandler(ids, "activity", onSelect);
    const away = holder(false);
    handler({ detail: { button: GamepadButton.BUMPER_RIGHT }, currentTarget: away } as never);
    const gone = holder(true, false);
    handler({ detail: { button: GamepadButton.BUMPER_RIGHT }, currentTarget: gone } as never);
    expect(onSelect).not.toHaveBeenCalled();
    expect(holderHasFocus(away)).toBe(false);
    away.remove();
  });

  it("moves the focus to the tab it opens, so no other tab keeps the focus box", async () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();
    const here = holder(true);
    expect(holderHasFocus(here)).toBe(true);
    tabSwitchHandler(
      ids,
      "activity",
      onSelect,
    )({
      detail: { button: GamepadButton.BUMPER_RIGHT },
      currentTarget: here,
    } as never);
    expect(onSelect).toHaveBeenCalledWith("stuff");
    vi.runAllTimers();
    expect((document.activeElement as HTMLElement).dataset.tabId).toBe("stuff");
    vi.useRealTimers();
    here.remove();
  });

  // Core 3.4.15 queue, item 10: RB moved the marker while Steam's focus box stayed
  // behind, because a DOM focus() does not move Steam's gamepad focus.
  it("moves Steam's gamepad focus through the opened tab's navigation node", () => {
    vi.useFakeTimers();
    const nodes: TabNavNodes = new Map();
    const takeFocus = vi.fn(() => true);
    tabNavNode(nodes, "stuff").current = { TakeFocus: takeFocus };
    const here = holder(true);
    tabSwitchHandler(
      ids,
      "activity",
      vi.fn(),
      nodes,
    )({
      detail: { button: GamepadButton.BUMPER_RIGHT },
      currentTarget: here,
    } as never);
    vi.runAllTimers();
    expect(takeFocus).toHaveBeenCalledTimes(1);
    // The node took it: no DOM focus as well.
    expect((document.activeElement as HTMLElement).dataset.tabId).toBe("activity");
    vi.useRealTimers();
    here.remove();
  });

  it("falls back to the DOM focus when Steam filled no node or the node refused", () => {
    vi.useFakeTimers();
    const nodes: TabNavNodes = new Map();
    tabNavNode(nodes, "activity").current = { TakeFocus: () => false };
    const here = holder(true);
    here.querySelector<HTMLElement>('[data-tab-id="stuff"]')?.focus();
    tabSwitchHandler(
      ids,
      "stuff",
      vi.fn(),
      nodes,
    )({
      detail: { button: GamepadButton.BUMPER_LEFT },
      currentTarget: here,
    } as never);
    vi.runAllTimers();
    expect((document.activeElement as HTMLElement).dataset.tabId).toBe("activity");
    vi.useRealTimers();
    here.remove();
  });
});

describe("tabNavNode", () => {
  it("keeps one holder per tab across renders, and the bar hands it to Steam as navRef", () => {
    const nodes: TabNavNodes = new Map();
    const first = tabNavNode(nodes, "community");
    expect(tabNavNode(nodes, "community")).toBe(first);
    render(<PanelTabBar activeTab="activity" onSelect={vi.fn()} navNodes={nodes} />);
    expect([...nodes.keys()]).toEqual(["community", "activity", "stuff", "gameinfo"]);
  });
});
