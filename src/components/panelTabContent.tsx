/**
 * The panes of the game detail panel's active tab that are built per render.
 *
 * Only the panes of the tab the user is looking at are created. That is
 * load-bearing for the saves pane: `SavesTab` fetches on mount, so building it
 * for a tab nobody opened would fire those requests on every game page.
 *
 * What each tab holds is listed in `docs/architecture/rom-game-page.md`. The
 * Overview cards, the activity feed, the Community pane, the achievements and
 * Core's How long to beat card are not built here: the panel places them,
 * because they need the extension registry or are mounted for every ROM.
 */

import type { ReactElement } from "react";
import { Focusable } from "@decky/ui";
import { BiosTab } from "./BiosTab";
import { CloudSavesRow } from "./CloudSavesRow";
import { FocusOnMountButton } from "./FocusOnMountButton";
import { GameContentSection } from "./GameContentSection";
import { GameInfoTab, romFileSection } from "./GameInfoTab";
import { infoRow, section } from "./panelSection";
import { RomMediaTab } from "./RomMediaTab";
import { SavesTab } from "./SavesTab";
import { SlotSetupWizard } from "./SlotSetupWizard";
import type { PanelState, RomBinding } from "./panelState";

interface TabContentContext {
  readonly appId: number;
  readonly binding: RomBinding;
  readonly state: PanelState;
}

/** Tell every surface showing this ROM that its save-sync facts moved. */
function announceSaveSyncChange(romId: number): void {
  globalThis.dispatchEvent(
    new CustomEvent("romm_data_changed", {
      detail: { type: "save_sync", rom_id: romId },
    }),
  );
}

/** The Game Info tab's panel (cover, description, facts, features) and its buttons. */
export function gameInfoPane(
  { appId, state }: Pick<TabContentContext, "appId" | "state">,
  onOpenTab: (tab: string) => void,
  onOpenProperties: () => void,
  focusProperties = false,
): ReactElement {
  return (
    <GameInfoTab
      key="tab-details"
      appId={appId}
      romName={state.romName}
      regions={state.regions}
      languages={state.languages}
      metadata={state.metadata}
      platformName={state.platformName}
      coverBase64={state.coverBase64}
      raId={state.raId}
      saveSyncEnabled={state.saveSyncEnabled}
      onOpenTab={onOpenTab}
      onOpenProperties={onOpenProperties}
      focusProperties={focusProperties}
    />
  );
}

/**
 * Game Info's Properties view: the technical details a Steam game keeps in its
 * Properties — the ROM file, the emulator and its BIOS, the save-sync slots and
 * files (with versions and conflicts), and the updates and DLC — under a way
 * back to Game Info. The way back takes the focus, except when Properties was
 * asked for at its BIOS section (the play bar's BIOS warning): then the BIOS
 * section does.
 */
export function propertiesPane(ctx: TabContentContext, onClose: () => void): ReactElement {
  const { binding, state } = ctx;
  const emulator = state.biosStatus ? null : (state.coreInfo?.active_core_label ?? null);
  const biosFocus = state.biosStatus ? (state.biosFocusRequest ?? 0) : 0;
  return (
    <div key="tab-properties" className="romm-properties" data-romm="true">
      <div className="romm-core-section">
        <div className="romm-core-heading">Properties</div>
        <Focusable className="romm-gi-buttons" flow-children="row">
          <FocusOnMountButton takeFocus={biosFocus === 0} onClick={onClose}>
            Back to Game Info
          </FocusOnMountButton>
        </Focusable>
      </div>
      {romFileSection(state.installed, state.installedRom)}
      {emulator ? section("emulator", "Emulator", infoRow("active-core", "Active Core", emulator)) : null}
      <BiosTab
        biosStatus={state.biosStatus}
        biosLevel={state.biosLevel}
        coreInfo={state.coreInfo}
        isActive={true}
        focusRequest={biosFocus}
      />
      {state.saveSyncEnabled ? (
        <div key="properties-saves" className="romm-core-section">
          <div className="romm-core-heading">Save sync with RomM</div>
          <div className="romm-core-panel romm-saves-panel">{savesBody(ctx)}</div>
        </div>
      ) : null}
      {state.installed ? (
        <GameContentSection key={`content-${binding.romId}`} romId={binding.romId} romName={state.romName} />
      ) : null}
    </div>
  );
}

/** The Your stuff tab's media pane: the cover and the artwork picker, under Steam's kind of heading. */
export function mediaPane({ appId, binding, state }: TabContentContext): ReactElement {
  return (
    <div key="tab-media" className="romm-core-section" data-romm="true">
      <div className="romm-core-heading">Artwork</div>
      <RomMediaTab appId={appId} romId={binding.romId} romName={state.romName} coverBase64={state.coverBase64} />
    </div>
  );
}

/**
 * The Your stuff tab's saves: the slot setup until it is done, then the one
 * console-style row (its details are in Properties); null while save sync is off.
 */
export function savesPane(ctx: TabContentContext, onOpenDetails: () => void): ReactElement | null {
  const { state } = ctx;
  if (!state.saveSyncEnabled) return null;

  return (
    <div key="tab-saves-section" className="romm-core-section" data-romm="true">
      <div className="romm-core-heading">Saves</div>
      {state.slotConfirmed ? (
        <Focusable flow-children="column">
          <CloudSavesRow
            saveStatus={state.saveStatus}
            conflictCount={state.conflicts.length}
            onOpenDetails={onOpenDetails}
          />
        </Focusable>
      ) : (
        <div className="romm-core-panel romm-saves-panel">{savesBody(ctx)}</div>
      )}
    </div>
  );
}

function savesBody({ appId, binding, state }: TabContentContext): ReactElement {
  const romId = binding.romId;

  if (!state.slotConfirmed) {
    return (
      <SlotSetupWizard
        key="tab-slot-setup"
        romId={romId}
        onComplete={() => {
          // Bound for the same reason the slot switch below is: the wizard calls
          // this after awaiting the confirm, and its key does not carry the ROM either. `slotConfirmed`
          // is the gate deciding which of the two panes this function builds, so a
          // stale `true` puts a saves tab in front of a version whose tracking is
          // not configured (#1754).
          binding.write((prev) => ({ ...prev, slotConfirmed: true }));
          announceSaveSyncChange(romId);
        }}
      />
    );
  }

  return (
    <SavesTab
      key="tab-saves"
      appId={appId}
      romId={romId}
      saveStatus={state.saveStatus}
      conflicts={state.conflicts}
      activeSlot={state.activeSlot}
      activeSlotKnown={state.activeSlotKnown}
      availableSlots={state.availableSlots}
      lastKnownSlots={state.lastKnownSlots}
      slotsLoading={state.slotsLoading}
      onSlotSwitched={(newSlot, newStatus) => {
        // `SavesTab` calls this after awaiting the switch, and its React key does
        // not carry the ROM: it survives the version switch that re-points the panel to
        // another rom_id under the same appId, still holding the callback it was
        // rendered with. Only the ROM this pane was built for separates that
        // answer from one about the version now showing (#1754).
        binding.write((prev) => ({
          ...prev,
          activeSlot: newSlot === "" ? null : newSlot,
          // A completed switch is an answer about the active slot in its own
          // right — the announce below re-reads the list, but the tab must not
          // fall back to "unknown" for the round trip in between (#1747).
          activeSlotKnown: true,
          saveStatus: newStatus,
          conflicts: newStatus.conflicts ?? [],
        }));
        announceSaveSyncChange(romId);
      }}
    />
  );
}
