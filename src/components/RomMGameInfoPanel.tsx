/**
 * RomMGameInfoPanel — the RomM panel injected below the PlaySection on game
 * detail pages.
 *
 * The shell around the Activity / Your stuff / Community / Game Info tabs (a
 * Steam game page's, in Steam's order and words, each holding what Steam's holds:
 * see `docs/architecture/rom-game-page.md`) and the panes they hold: it owns
 * the panel's ROM identity, its event lane, the tab selection, and the
 * whole-panel replacements (version mismatch, corrupt-settings reset, pending
 * RetroDECK migration) that pre-empt all of them. It also hosts the tabs and
 * Overview cards other plugins register (`utils/gamePageExtensions.ts`), handing
 * each the context of the ROM the panel shows at that render — so a version
 * switch reaches them through the same state write that re-keys the panes.
 *
 * The panel body itself takes no ROM-level actions — download, play, uninstall,
 * version and core selection live in the RomMPlaySection gear menu. The panes
 * below it are not all passive: the saves pane switches slots and rolls back
 * versions.
 *
 * CSS classes prefixed with `romm-panel-` are injected separately by styleInjector.
 */

import { useState, useEffect, useRef, useMemo, useCallback, FC } from "react";
import { Focusable, GamepadButton, NavEntryPositionPreferences, type GamepadEvent } from "@decky/ui";
import { refreshMigrationState, logError } from "../api/backend";
import { AchievementsTab } from "./AchievementsTab";
import { PanelTabBar, TAB_SWITCH_ACTIONS, panelTabs, tabSwitchHandler, type TabNavNodes } from "./PanelTabBar";
import { SaveSortWarning } from "./SaveSortWarning";
import { bindRomInState, loadData, type PanelReadSeqs, type PanelState } from "./panelState";
import { wirePanelEvents } from "./panelEvents";
import { useSaveSlotsLoad } from "./panelSlotsLoad";
import { gameInfoPane, mediaPane, propertiesPane, savesPane } from "./panelTabContent";
import { setMigrationStatus, useMigrationStatus } from "../utils/migrationStore";
import { useSettingsResetState } from "../utils/settingsResetStore";
import { setSaveSortMigrationStatus, useSaveSortMigrationState } from "../utils/saveSortMigrationStore";
import { VersionErrorCard, useVersionError } from "./VersionErrorCard";
import { MigrationBlockedCard } from "./MigrationBlockedCard";
import { SettingsResetCard } from "./SettingsResetCard";
import { detach } from "../utils/detach";
import {
  extensionLabel,
  extensionTabKey,
  FORGE_MODS_EXTENSION_ID,
  useGamePageExtensions,
  visibleExtensions,
  DEFAULT_EXTENSION_ORDER,
  type RomPageContext,
} from "../utils/gamePageExtensions";
import { ExtensionOverviewCards, ExtensionTabPane } from "./GamePageExtensions";
import { CoreHltbGameInfo } from "./CoreGameViewParts";
import { CommunityPane } from "./CommunityPane";
import { ActivityFeed } from "./ActivityFeed";
import { COLLECTOR_MODS_TAB, DEFAULT_ROM_TAB, romTabFor } from "../utils/coreGameView";
import { nativeLook } from "../utils/nativeLook";
import { holdScreens, openScreenTwoTab, returnToPlayBar, scrollToScreenOne } from "../utils/scrollHelpers";
import { onRomTabRequest, takeRomTabRequest } from "../utils/romTabRequest";
import { CoreStars } from "./CoreStars";
import { ModsTab } from "./ModsTab";

function pageLocale(): string {
  return globalThis.navigator.language || "en";
}

interface RomMGameInfoPanelProps {
  appId: number;
}

export const RomMGameInfoPanel: FC<RomMGameInfoPanelProps> = ({ appId }) => {
  // Subscribe to version error — re-renders when global state changes
  const versionError = useVersionError();

  const [state, setState] = useState<PanelState>({
    loading: true,
    romId: null,
    romName: "",
    platformName: "",
    platformSlug: "",
    installed: false,
    installedRom: null,
    metadata: null,
    coverBase64: null,
    biosStatus: null,
    biosLevel: null,
    coreInfo: null,
    saveSyncEnabled: false,
    saveStatus: null,
    conflicts: [],
    error: false,
    activeTab: DEFAULT_ROM_TAB,
    raId: null,
    achievements: null,
    slotConfirmed: false,
    activeSlot: "default",
    activeSlotKnown: false,
    availableSlots: [],
    lastKnownSlots: null,
    slotsLoading: false,
    regions: [],
    languages: [],
  });
  const romIdRef = useRef<number | null>(null);
  const belowRef = useRef<HTMLDivElement | null>(null);
  // Tracks the panel's own platform so the broadcast `bios` data-changed
  // handler can reject events for other platforms without a stale closure
  // (mirrors romIdRef). bios events fan out to every mounted panel (#1082).
  const platformSlugRef = useRef<string>("");
  // Load-once gate for the lazy saves pane data; the rule it enforces is stated
  // at `panelSlotsLoad.ts`. It lives here because a version switch resets it.
  const slotsLoadedRef = useRef(false);
  // Read sequences ordering two answers about the same ROM; the rule they
  // enforce is stated at `takeReadTicket`. They live here because the loads, the
  // event lane and the lazy slots lane take tickets from the same counters.
  const readSeqs = useRef<PanelReadSeqs>({ detail: 0, saveStatus: 0, slots: 0, slotTracking: 0, bios: 0 });
  const migration = useMigrationStatus();
  const settingsReset = useSettingsResetState();
  const saveSortPending = useSaveSortMigrationState().pending;

  useEffect(() => {
    refreshMigrationState()
      .then(({ retrodeck, save_sort }) => {
        setMigrationStatus(retrodeck);
        setSaveSortMigrationStatus(save_sort);
      })
      .catch((e) => logError(`Failed to refresh migration state: ${e}`));
  }, [appId]);

  useEffect(() => {
    let cancelled = false;

    detach(loadData(appId, () => cancelled, romIdRef, platformSlugRef, readSeqs, setState));

    const unwire = wirePanelEvents({
      appId,
      cancelled: () => cancelled,
      romIdRef,
      platformSlugRef,
      slotsLoadedRef,
      readSeqs,
      setState,
    });

    return () => {
      cancelled = true;
      unwire();
    };
  }, [appId]);

  useSaveSlotsLoad(state, slotsLoadedRef, readSeqs, setState);

  // An outside request for a tab (`utils/romTabRequest.ts`) is taken by the
  // first load; a page already loaded for this appId takes it here instead.
  const loaded = !state.loading && state.romId !== null;
  useEffect(() => {
    if (!loaded) return undefined;
    return onRomTabRequest((requestedFor) => {
      if (requestedFor !== appId) return;
      const reveal = takeRomTabRequest(appId);
      if (reveal) setState((prev) => ({ ...prev, activeTab: reveal.tab, revealTab: reveal }));
    });
  }, [appId, loaded]);

  // The Core page holds Steam's page scroller on one of its two screens. The
  // page element appears only once the ROM has loaded, so every render checks
  // which game view is held.
  const heldView = useRef<{ view: HTMLElement; release: () => void } | null>(null);
  useEffect(() => {
    const view = belowRef.current?.closest<HTMLElement>(".romm-game-view") ?? null;
    if (heldView.current?.view === view) return;
    heldView.current?.release();
    heldView.current = view ? { view, release: holdScreens(view) } : null;
  });
  useEffect(
    () => () => {
      heldView.current?.release();
      heldView.current = null;
    },
    [],
  );
  // A requested tab is shown, not just selected: under the Core look it is on
  // screen two, which `holdScreens` keeps in view only while it has the focus.
  useEffect(() => {
    if (state.revealTab && belowRef.current) openScreenTwoTab(belowRef.current, state.revealTab.tab);
  }, [state.revealTab]);
  // A tab opens at its top, as Steam's do; so do Game Info's Properties view and the way back.
  useEffect(() => {
    const content = belowRef.current?.querySelector<HTMLElement>(".romm-tab-content");
    if (content) content.scrollTop = 0;
  }, [state.activeTab, state.propertiesOpen]);
  // Whether the Properties view was just left, so Game Info's Properties button takes the focus as it shows.
  const [leftProperties, setLeftProperties] = useState(false);

  // Each tab's navigation node, so LB / RB move Steam's focus with the open tab.
  const [tabNavNodes] = useState<TabNavNodes>(() => new Map());
  const extensions = useGamePageExtensions();
  const openExtensionTab = useCallback(
    (extensionId: string) => setState((prev) => ({ ...prev, activeTab: extensionTabKey(extensionId) })),
    [],
  );
  const extensionCtx = useMemo<RomPageContext | null>(
    () =>
      state.romId
        ? {
            appId,
            romId: state.romId,
            name: state.romName,
            platformSlug: state.platformSlug,
            platformName: state.platformName,
            installed: state.installed,
            locale: pageLocale(),
            openTab: openExtensionTab,
          }
        : null,
    [appId, state.romId, state.romName, state.platformSlug, state.platformName, state.installed, openExtensionTab],
  );

  // --- Version mismatch — replace entire panel with polished error card ---
  if (versionError) {
    return (
      <div data-romm="true">
        <VersionErrorCard message={versionError} />
      </div>
    );
  }

  // --- Corrupt-settings reset — surface the reason instead of a bare "offline" ---
  if (settingsReset.pending) {
    return (
      <div data-romm="true">
        <SettingsResetCard backedUpTo={settingsReset.backedUpTo} compact={true} />
      </div>
    );
  }

  // --- Pending RetroDECK migration — block the page until resolved ---
  if (migration.pending) {
    return (
      <div data-romm="true">
        <MigrationBlockedCard />
      </div>
    );
  }

  // --- Loading state ---
  // Use minHeight so Steam's scroll container allocates enough space
  // before async data loads and expands the panel.
  if (state.loading) {
    return (
      <div data-romm="true" className="romm-panel-container" style={{ minHeight: "500px" }}>
        <div className="romm-panel-loading">Loading...</div>
      </div>
    );
  }

  // --- Error / not found state ---
  if (state.error || !state.romId || !extensionCtx) {
    return null;
  }

  const romId = state.romId;
  const ctx = extensionCtx;
  const corePage = nativeLook();
  const extensionTabs = visibleExtensions(extensions, "tab", ctx);
  const activeExtension = extensionTabs.find((e) => extensionTabKey(e.extension.id) === state.activeTab) ?? null;
  const forgeTab = extensionTabs.some((e) => e.extension.id === FORGE_MODS_EXTENSION_ID);
  const ownModsTab = corePage && !!state.installed && !forgeTab;
  // An extension tab that unregistered or stopped being available (or the own
  // Mods tab once Forge's takes over) leaves the user on Activity, the first
  // tab, instead of an empty body.
  const activeTab =
    (state.activeTab.startsWith("ext:") && !activeExtension) || (state.activeTab === COLLECTOR_MODS_TAB && !ownModsTab)
      ? DEFAULT_ROM_TAB
      : state.activeTab;
  const tabState = activeTab === state.activeTab ? state : { ...state, activeTab };
  const openTab = (tabId: string) => {
    const tab = romTabFor(tabId);
    if (tab)
      setState((prev) =>
        prev.activeTab === tab && !prev.propertiesOpen
          ? prev
          : { ...prev, activeTab: tab, propertiesOpen: false, biosFocusRequest: 0 },
      );
  };
  const openProperties = () => {
    setLeftProperties(false);
    setState((prev) => ({ ...prev, activeTab: "gameinfo", propertiesOpen: true, biosFocusRequest: 0 }));
  };
  const closeProperties = () => {
    setLeftProperties(true);
    setState((prev) => ({ ...prev, propertiesOpen: false, biosFocusRequest: 0 }));
  };
  const propertiesOpen = activeTab === "gameinfo" && !!state.propertiesOpen;
  // Enhancements (Community) opens Forge's Mods tab when Forge is on the page, else The Collector's own Mods tab.
  const openEnhancements = forgeTab
    ? () => openExtensionTab(FORGE_MODS_EXTENSION_ID)
    : ownModsTab
      ? () => openTab(COLLECTOR_MODS_TAB)
      : null;
  const paneCtx = { appId, binding: bindRomInState(romId, setState), state: tabState };
  const extensionTabItems = [
    ...extensionTabs.map((e) => ({
      id: extensionTabKey(e.extension.id),
      label: extensionLabel(e.extension, ctx.locale),
      order: e.extension.order ?? DEFAULT_EXTENSION_ORDER,
    })),
    ...(ownModsTab ? [{ id: COLLECTOR_MODS_TAB, label: "Mods", order: Number.MAX_SAFE_INTEGER }] : []),
  ];
  // LB / RB switch tabs from anywhere on screen two: the handler sits on the
  // Focusable holding both the tab bar and the content, as Steam's tabbed page
  // does. Not @decky/ui's Tabs: Core and Forge wrap that component for Steam's
  // page (Core's isGameTabs, Forge's Mods tab) and would inject into this one too.
  const onTabButton = tabSwitchHandler(
    panelTabs(extensionTabItems).map((t) => t.id),
    activeTab,
    openTab,
    tabNavNodes,
  );
  // Up from the tab row goes back to the play bar control the focus came down
  // from, as on Steam's page, rather than wherever the play bar's own entry rule
  // would put it.
  const onHolderButton = (evt: GamepadEvent) => {
    onTabButton(evt);
    const detail = evt.detail as { button: number; is_repeat?: boolean };
    if (detail.button !== GamepadButton.DIR_UP) return;
    const from = evt.target instanceof HTMLElement ? evt.target.closest<HTMLElement>(".romm-tab") : null;
    if (from) returnToPlayBar(from);
  };

  const body = (
    <>
      {saveSortPending ? <SaveSortWarning key="save-sort-warning" /> : null}
      <PanelTabBar
        activeTab={activeTab}
        extensionTabs={extensionTabItems}
        onSelect={openTab}
        preferredFocus={true}
        navNodes={tabNavNodes}
      />
      <Focusable
        noFocusRing={true}
        className="romm-tab-content"
        flow-children="column"
        style={{ paddingBottom: "48px" }}
      >
        {activeTab === "activity" ? <ExtensionOverviewCards key="ext-cards" entries={extensions} ctx={ctx} /> : null}
        {activeExtension ? <ExtensionTabPane key="ext-tab" entry={activeExtension} ctx={ctx} /> : null}
        {activeTab === COLLECTOR_MODS_TAB ? (
          <ModsTab key={`mods-${romId}`} romId={romId} gameName={state.romName} />
        ) : null}
        {/* Mounted for every ROM and rendering nothing unless Activity (where it
            draws the activity feed with its digest) or Your stuff (the achievements
            section) is open. That is load-bearing:
            the list is fetched by the pane itself, and unmounting it on a tab
            switch would re-fetch (and re-spinner) on every visit. Its key is the
            ROM, so a version switch remounts it — which is how its per-rom state
            and load-once gate re-key. */}
        <AchievementsTab
          key={`achievements-${romId}`}
          romId={romId}
          raId={state.raId}
          isActive={activeTab === "activity" || activeTab === "stuff"}
          placement={activeTab === "activity" ? "summary" : "full"}
          renderSummary={(digest) => (
            <ActivityFeed
              appId={appId}
              saveSyncEnabled={state.saveSyncEnabled}
              saveStatus={state.saveStatus}
              digest={digest}
              onViewAll={() => openTab("stuff")}
            />
          )}
        />
        {activeTab === "stuff" ? savesPane(paneCtx, openProperties) : null}
        {activeTab === "stuff" ? mediaPane(paneCtx) : null}
        {activeTab === "community" ? (
          <CommunityPane
            key={`community-${romId}`}
            appId={appId}
            romId={romId}
            raId={state.raId}
            name={state.romName}
            platformName={state.platformName}
            onOpenEnhancements={openEnhancements}
          />
        ) : null}
        {propertiesOpen ? propertiesPane(paneCtx, closeProperties) : null}
        {activeTab === "gameinfo" && !propertiesOpen
          ? gameInfoPane({ appId, state: tabState }, openTab, openProperties, leftProperties)
          : null}
        {activeTab === "gameinfo" && !propertiesOpen ? (
          <CoreHltbGameInfo key="core-hltb-info" appId={appId} romId={romId} name={state.romName} />
        ) : null}
      </Focusable>
    </>
  );

  if (!corePage)
    return (
      <div data-romm="true">
        <Focusable
          flow-children="column"
          navEntryPreferPosition={NavEntryPositionPreferences.PREFERRED_CHILD}
          onButtonDown={onTabButton}
          actionDescriptionMap={TAB_SWITCH_ACTIONS}
        >
          {body}
        </Focusable>
      </div>
    );

  // Screen two is the Core page (`.romm-core-page`, the Starfield host Core UI
  // knows), held in view while it has the focus (`holdScreens`); Y goes back to
  // screen one.
  return (
    <div data-romm="true" className="romm-core-page romm-core-below" ref={belowRef}>
      <div className="romm-core-scrim" aria-hidden="true" />
      <CoreStars />
      <Focusable
        className="romm-core-holder"
        flow-children="column"
        navEntryPreferPosition={NavEntryPositionPreferences.PREFERRED_CHILD}
        onButtonDown={onHolderButton}
        actionDescriptionMap={TAB_SWITCH_ACTIONS}
        onOptionsButton={() => {
          if (belowRef.current) scrollToScreenOne(belowRef.current);
        }}
        onOptionsActionDescription="Scroll to top"
      >
        {body}
      </Focusable>
    </div>
  );
};
