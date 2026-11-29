/**
 * PanelTabBar — the tab strip of the ROM game page's screen two.
 *
 * The same tabs as a Steam game page, in Steam's order and words: Activity,
 * Your stuff, Community, Game Info (`ROM_TABS`), every one present for every
 * ROM, then the tabs other plugins registered (`utils/gamePageExtensions.ts`),
 * already filtered and labelled, among themselves by their `order` — so Forge's
 * Mods comes last, as on Steam's page. The active tab carries one crimson
 * underline (Core design).
 *
 * CSS classes prefixed with `romm-tab` are styled by styleInjector and, on the
 * Core page, by `utils/corePageStyles.ts`.
 */

import { FC } from "react";
import { DialogButton, Focusable } from "@decky/ui";
import { ROM_TABS } from "../utils/coreGameView";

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
}

export const PanelTabBar: FC<PanelTabBarProps> = ({ activeTab, extensionTabs = [], onSelect }) => {
  const tabs = [
    ...ROM_TABS.map((t) => ({ id: t.id as string, label: t.label as string })),
    ...[...extensionTabs].sort((a, b) => a.order - b.order),
  ];

  return (
    <Focusable className="romm-tab-bar" flow-children="right" data-romm="true">
      {tabs.map((t) => (
        <DialogButton
          key={`tab-${t.id}`}
          className={`romm-tab ${activeTab === t.id ? "romm-tab-active" : ""}`}
          onClick={() => onSelect(t.id)}
          noFocusRing={true}
        >
          {t.label}
        </DialogButton>
      ))}
    </Focusable>
  );
};
