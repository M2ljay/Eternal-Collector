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
 * document and holds the focus.
 *
 * CSS classes prefixed with `romm-tab` are styled by styleInjector and, on the
 * Core page, by `utils/corePageStyles.ts`.
 */

import { FC } from "react";
import { DialogButton, Focusable, GamepadButton, NavEntryPositionPreferences, type GamepadEvent } from "@decky/ui";
import { ROM_TABS, adjacentTab } from "../utils/coreGameView";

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
 * after; held-button repeats are ignored, and either end does nothing. Focus
 * moves to the opened tab, so the focus box never stays on the tab left behind
 * while the marker moves on.
 */
export function tabSwitchHandler(
  tabIds: readonly string[],
  activeTab: string,
  onSelect: (tabId: string) => void,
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
      Array.from(holder?.querySelectorAll<HTMLElement>(".romm-tab") ?? [])
        .find((tab) => tab.dataset.tabId === next)
        ?.focus();
    }, 0);
  };
}

export const PanelTabBar: FC<PanelTabBarProps> = ({
  activeTab,
  extensionTabs = [],
  onSelect,
  preferredFocus = false,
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
