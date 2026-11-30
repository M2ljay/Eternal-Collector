/**
 * The Activity tab's own card on a ROM game page (Core design): Save sync, a
 * button that opens the saves in Your stuff, placed by `order` among the cards
 * other plugins register (Core's How long to beat, always first; Forge's Mods).
 * The achievements are summed up in their own section under the cards
 * (`AchievementsTab`, placement "summary"), as Steam's Activity does. Render only, from the panel's
 * state for the ROM it shows, so a version switch re-renders them with the
 * switched-to version's answers and nothing is read here.
 *
 * Other plugins' Overview cards (Forge's Mods card, a Club card) join the same
 * grid through the game page registry.
 */

import type { ReactNode } from "react";
import { DialogButton } from "@decky/ui";
import type { SaveStatus } from "../types";
import { core } from "../theme/coreTokens";

export interface RomOverviewCardsProps {
  saveSyncEnabled: boolean;
  saveStatus: SaveStatus | null;
  conflictCount: number;
  onOpenTab: (tab: string) => void;
}

interface SaveChip {
  label: string;
  background: string;
  color: string;
}

/**
 * The Save sync card's chip: the setting, then conflicts, then the backend's
 * resolved display. Core's palette has crimson for a problem and greys for the
 * rest, so "synced" is a quiet raised chip and only a conflict is crimson.
 */
export function saveSyncChip(enabled: boolean, status: SaveStatus | null, conflictCount: number): SaveChip {
  const quiet = { background: core.gunmetalRaised, color: core.steel };
  if (!enabled) return { label: "Off", ...quiet };
  if (conflictCount > 0) return { label: "Conflict", background: core.crimson, color: core.white };
  switch (status?.save_sync_display?.status) {
    case "synced":
      return { label: "Synced with RomM", background: core.gunmetalRaised, color: core.white };
    case "pending":
      return { label: "Waiting to sync", ...quiet };
    case "conflict":
      return { label: "Conflict", background: core.crimson, color: core.white };
    default:
      return { label: status ? "No saves yet" : "Not checked yet", ...quiet };
  }
}

/** A card The Collector draws itself, placed among the registered cards by `order`. */
export interface BuiltinCard {
  key: string;
  order: number;
  node: ReactNode;
}

/** Card orders: Forge's Mods card goes at 20 (10 stays free for a RetroAchievements card), a Club card at 40. */
export const BUILTIN_CARD_ORDER = { achievements: 10, saves: 30 } as const;

export function romOverviewCards({
  saveSyncEnabled,
  saveStatus,
  conflictCount,
  onOpenTab,
}: RomOverviewCardsProps): BuiltinCard[] {
  const chip = saveSyncChip(saveSyncEnabled, saveStatus, conflictCount);
  const cards: BuiltinCard[] = [];
  cards.push({
    key: "saves",
    order: BUILTIN_CARD_ORDER.saves,
    node: (
      <DialogButton
        className="romm-core-card"
        onClick={() => {
          if (saveSyncEnabled) onOpenTab("stuff");
        }}
      >
        <div className="romm-core-card-title">Save sync</div>
        <span className="romm-core-status-chip" style={{ background: chip.background, color: chip.color }}>
          {chip.label}
        </span>
        <div className="romm-core-card-note">
          {saveSyncEnabled ? "Slots, versions and conflicts" : "Turn it on in The Collector's settings"}
        </div>
      </DialogButton>
    ),
  });
  return cards;
}
