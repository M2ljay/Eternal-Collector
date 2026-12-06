/**
 * PanelTabBar — the tab strip of the ROM game page's screen two.
 *
 * The same tabs as a Steam game page, in Steam's order and words: Activity,
 * Your stuff, Community, Game Info (`ROM_TABS`), every one present for every
 * ROM, then the tabs other plugins registered (`utils/gamePageExtensions.ts`),
 * already filtered and labelled, among themselves by their `order` — so Forge's
 * Mods comes last, as on Steam's page. The open tab carries one crimson marker
 * under its label (Core design); its lettering never changes weight, so no tab
 * moves when another opens.
 *
 * As on Steam's tabbed page, the focused tab is the open tab: a tab that takes
 * the gamepad focus (stick or D-pad) opens, and entering the bar lands on the
 * open tab (`PREFERRED_CHILD` with `preferredFocus` on it), so the focus box and
 * the marker are never on two tabs.
 *
 * LB / RB are not handled here: the panel puts `tabSwitchHandler` on the
 * Focusable that holds both this bar and the tab's content, so the bumpers switch
 * tabs wherever focus is on screen two, as on Steam's page. The handler never
 * stops or prevents the event, and acts only while that holder is in the
 * document and holds the focus. It moves Steam's gamepad focus to the opened tab
 * through that tab's navigation node (`TabNavNodes`, filled through Steam's
 * `navRef`): a DOM `focus()` only marked the tab, so the open-tab marker moved
 * on while Steam's focus box stayed on the tab left behind (Core 3.4.15 queue,
 * item 10).
 *
 * CSS classes prefixed with `romm-tab` are styled by styleInjector and, on the
 * Core page, by `utils/corePageStyles.ts`.
 */

import { FC } from "react";
import { DialogButton, Focusable, GamepadButton, NavEntryPositionPreferences, type GamepadEvent } from "@decky/ui";
import { ROM_TABS, adjacentTab } from "../utils/coreGameView";
import type { NavNode } from "../utils/gamepadFocus";

/** One holder per tab id, which Steam fills with that tab's navigation node (`navRef`). */
export type TabNavNodes = Map<string, { current: NavNode | null }>;

/** The holder for *tabId*, made on first use so it stays the same object across renders. */
export function tabNavNode(nodes: TabNavNodes, tabId: string): { current: NavNode | null } {
  let holder = nodes.get(tabId);
  if (!holder) {
    holder = { current: null };
    nodes.set(tabId, holder);
  }
  return holder;
}

/**
 * Gives the tab *element* Steam's gamepad focus: its navigation node's
 * `TakeFocus()` when Steam filled one, else (an older client) the DOM focus.
 */
export function focusTab(element: HTMLElement | undefined, node: NavNode | null | undefined): void {
  if (!element?.isConnected) return;
  if (node?.TakeFocus()) return;
  element.focus();
}

/** A tab another plugin contributed: `id` is the panel's `activeTab` key for it. */
export interface ExtensionTabItem {
  id: string;
  label: string;
  order: number;
}

interface PanelTabBarProps {
  activeTab: string;
  extensionTabs?: readonly ExtensionTabItem[];
  onSelect: (tabId: string) => void;
  /** Whether the bar is where focus enters the Focusable holding it (the tab row on screen two). */
  preferredFocus?: boolean;
  /** Where each tab's navigation node is kept, for LB / RB to move Steam's focus (`tabSwitchHandler`). */
  navNodes?: TabNavNodes;
}

/** Every tab in the bar, in its order: the four ROM tabs, then the extension tabs by `order`. */
export function panelTabs(extensionTabs: readonly ExtensionTabItem[] = []): { id: string; label: string }[] {
  return [
    ...ROM_TABS.map((t) => ({ id: t.id as string, label: t.label as string })),
    ...[...extensionTabs].sort((a, b) => a.order - b.order),
  ];
}

/** The footer hints for the bumpers, as Steam's tabbed page shows them. */
export const TAB_SWITCH_ACTIONS = {
  [GamepadButton.BUMPER_LEFT]: "Previous tab",
  [GamepadButton.BUMPER_RIGHT]: "Next tab",
};

/** Whether *holder* is in the document and holds the gamepad focus (Steam marks it `gpfocus`) or the DOM focus. */
export function holderHasFocus(holder: HTMLElement): boolean {
  if (!holder.isConnected) return false;
  const focused = holder.ownerDocument.activeElement;
  return (!!focused && holder.contains(focused)) || holder.querySelector(".gpfocus") !== null;
}

/**
 * An `onButtonDown` handler: LB opens the tab before the open one, RB the one
 * after; held-button repeats are ignored, and either end does nothing. Steam's
 * gamepad focus moves to the opened tab (through its node in *navNodes*), so the
 * focus box never stays on the tab left behind while the marker moves on.
 */
export function tabSwitchHandler(
  tabIds: readonly string[],
  activeTab: string,
  onSelect: (tabId: string) => void,
  navNodes?: TabNavNodes,
): (evt: GamepadEvent) => void {
  return (evt) => {
    const detail = evt.detail as { button: number; is_repeat?: boolean };
    if (detail.is_repeat) return;
    // Only while this page is on screen and holds the focus: a press that reaches
    // a detached or unfocused holder is left alone, so RB anywhere else stays Steam's.
    const holder = evt.currentTarget instanceof HTMLElement ? evt.currentTarget : null;
    if (holder && !holderHasFocus(holder)) return;
    let step: -1 | 1;
    if (detail.button === GamepadButton.BUMPER_LEFT) step = -1;
    else if (detail.button === GamepadButton.BUMPER_RIGHT) step = 1;
    else return;
    const next = adjacentTab(tabIds, activeTab, step);
    if (!next || next === activeTab) return;
    onSelect(next);
    // `holder` is read now: the event's currentTarget is cleared once dispatch ends.
    setTimeout(() => {
      const element = Array.from(holder?.querySelectorAll<HTMLElement>(".romm-tab") ?? []).find(
        (tab) => tab.dataset.tabId === next,
      );
      focusTab(element, navNodes?.get(next)?.current);
    }, 0);
  };
}

export const PanelTabBar: FC<PanelTabBarProps> = ({
  activeTab,
  extensionTabs = [],
  onSelect,
  preferredFocus = false,
  navNodes,
}) => (
  <Focusable
    className="romm-tab-bar"
    preferredFocus={preferredFocus}
    flow-children="row"
    navEntryPreferPosition={NavEntryPositionPreferences.PREFERRED_CHILD}
    data-romm="true"
  >
    {panelTabs(extensionTabs).map((t) => (
      <DialogButton
        key={`tab-${t.id}`}
        className={`romm-tab ${activeTab === t.id ? "romm-tab-active" : ""}`}
        data-tab-id={t.id}
        {...(navNodes ? ({ navRef: tabNavNode(navNodes, t.id) } as Record<string, unknown>) : {})}
        preferredFocus={activeTab === t.id}
        onClick={() => onSelect(t.id)}
        onGamepadFocus={() => {
          if (t.id !== activeTab) onSelect(t.id);
        }}
        noFocusRing={true}
      >
        <span className="romm-tab-label">{t.label}</span>
      </DialogButton>
    ))}
  </Focusable>
);
