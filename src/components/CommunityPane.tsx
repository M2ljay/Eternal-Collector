/**
 * The Community tab of a ROM game page: the Walkthrough & Guides pane Core draws
 * on Steam's Community tab (Core 3.4.23 AC3, 3.4.24 P0 #6), so both pages hold
 * the same thing in the same place.
 *
 * When Core publishes its pane (`core.gameView` `WalkthroughGuides`), that is
 * what is drawn, inside its own error boundary keyed by the ROM (the rule every
 * component Core publishes follows on this page): a throw is logged and the
 * page's own pane is drawn in its place. Without Core's pane the page draws its
 * own in Core's layout: the Walkthrough strip (Start / Resume Walkthrough, the
 * game's walkthrough search), filter pills, and hairline guide rows (the YouTube
 * walkthrough and boss guide for the game and console, GameFAQs, and the
 * RetroAchievements game page for a game it knows). Under either, Enhancements
 * opens the game's mods (Forge's Mods tab, or The Collector's own), as one more
 * row. Guides open in Steam's browser. What Steam's Community has that a ROM
 * cannot (discussions, the Workshop) is left out.
 *
 * The panel keys it by the ROM, so the RetroAchievements link it reads and the
 * walkthrough it remembers belong to the ROM they were read for: a version
 * switch remounts it.
 */

import { useEffect, useState, type FC } from "react";
import { DialogButton, Focusable } from "@decky/ui";
import { debugLog, getAchievementGameLinks } from "../api/backend";
import { openRetroAchievementsPage } from "../utils/achievementJournal";
import { coreGameView } from "../utils/coreGameView";
import {
  markWalkthroughOpened,
  openGuide,
  openWalkthrough,
  readWalkthroughOpened,
  romGuideRows,
  shownRomGuideFilters,
  walkthroughStripState,
  type RomGuideFilter,
  type RomGuideRow,
} from "../utils/romGuides";
import { detach } from "../utils/detach";
import { ExtensionBoundary } from "./GamePageExtensions";

interface CommunityPaneProps {
  appId: number;
  romId: number;
  raId: number | null;
  name: string;
  platformName: string;
  /** Opens the game's mods; null hides the Enhancements row. */
  onOpenEnhancements?: (() => void) | null;
}

const FILTER_LABEL: Record<RomGuideFilter, string> = {
  all: "All",
  walkthroughs: "Walkthroughs",
  trophies: "Trophies & Bosses",
};

const GuideRowButton: FC<{ title: string; source: string; onOpen: () => void; id: string }> = ({
  title,
  source,
  onOpen,
  id,
}) => (
  <DialogButton className="romm-guide-row" data-romm-guide-row={id} onClick={onOpen}>
    <span className="romm-guide-title">{title}</span>
    <span className="romm-guide-source">{source}</span>
  </DialogButton>
);

/** The page's own Walkthrough & Guides pane, in the layout of Core's. */
export const RomWalkthroughGuides: FC<{ romId: number; raId: number | null; name: string; platformName: string }> = ({
  romId,
  raId,
  name,
  platformName,
}) => {
  const [gameUrl, setGameUrl] = useState<string | null>(null);
  const [filter, setFilter] = useState<RomGuideFilter>("all");
  const [clock, setClock] = useState(() => ({ opened: readWalkthroughOpened(romId), now: Date.now() }));
  const remember = () => {
    const at = markWalkthroughOpened(romId);
    setClock({ opened: at, now: at });
  };

  useEffect(() => {
    if (!raId) return;
    let cancelled = false;
    const load = async () => {
      try {
        const answer = await getAchievementGameLinks(romId);
        if (!cancelled && answer.success) setGameUrl(answer.game_url);
      } catch (e) {
        detach(debugLog(`Failed to load RetroAchievements links: ${e}`));
      }
    };
    detach(load());
    return () => {
      cancelled = true;
    };
  }, [romId, raId]);

  const rows = romGuideRows(name, platformName, gameUrl);
  const filters = shownRomGuideFilters(rows);
  const strip = walkthroughStripState(clock.opened, clock.now);
  const resume = () => {
    if (openWalkthrough(name, platformName)) remember();
  };
  const open = (row: RomGuideRow) => {
    const done = row.kind === "retroachievements" ? openRetroAchievementsPage(row.url) : openGuide(row.url);
    if (done && row.id === "walkthrough") remember();
  };
  const lastOpened =
    strip.state === "continue"
      ? strip.days === 0
        ? "Last opened today"
        : `Last opened ${strip.days} ${strip.days === 1 ? "day" : "days"} ago`
      : "Video · YouTube";

  if (!name) return <div className="romm-core-empty">{"No guides without the game's name."}</div>;
  return (
    <>
      <Focusable className="romm-walkthrough-strip" data-romm-walkthrough-strip={strip.state} flow-children="row">
        <div className="romm-walkthrough-text">
          <span className="romm-walkthrough-kicker">
            {strip.state === "continue" ? "Continue Walkthrough" : "Walkthrough"}
          </span>
          <b className="romm-walkthrough-name">{name}</b>
          <small className="romm-walkthrough-note">{lastOpened}</small>
        </div>
        <DialogButton className="romm-walkthrough-btn" onClick={resume}>
          {strip.state === "continue" ? "Resume Walkthrough" : "Start Walkthrough"}
        </DialogButton>
      </Focusable>
      {filters.length ? (
        <Focusable className="romm-guide-filters" data-romm-guide-filter={filter} flow-children="row">
          {filters.map((id) => (
            <DialogButton
              key={id}
              className="romm-guide-pill"
              data-romm-guide-pill={id}
              aria-pressed={filter === id}
              data-pressed={filter === id ? "true" : undefined}
              onClick={() => setFilter(id)}
              onGamepadFocus={() => setFilter(id)}
            >
              {FILTER_LABEL[id]}
            </DialogButton>
          ))}
        </Focusable>
      ) : null}
      <Focusable className="romm-guide-rows" flow-children="column">
        {rows
          .filter((row) => filter === "all" || row.filter === filter)
          .map((row) => (
            <GuideRowButton key={row.id} id={row.id} title={row.title} source={row.source} onOpen={() => open(row)} />
          ))}
      </Focusable>
    </>
  );
};

export const CommunityPane: FC<CommunityPaneProps> = ({
  appId,
  romId,
  raId,
  name,
  platformName,
  onOpenEnhancements,
}) => {
  const own = <RomWalkthroughGuides romId={romId} raId={raId} name={name} platformName={platformName} />;
  const CoreGuides = name ? coreGameView()?.WalkthroughGuides : null;
  return (
    <Focusable className="romm-community-guides" data-romm="true" flow-children="column">
      {CoreGuides ? (
        <div className="romm-core-guides" data-core-guides="1">
          <ExtensionBoundary key={`core.walkthrough:${romId}`} extensionId="core.walkthrough" fallback={own}>
            <CoreGuides appId={appId} name={name} platform={platformName} rom={true} />
          </ExtensionBoundary>
        </div>
      ) : (
        own
      )}
      {onOpenEnhancements ? (
        <Focusable className="romm-guide-rows romm-guide-extra" flow-children="column">
          <GuideRowButton id="enhancements" title="Enhancements" source="Mods" onOpen={onOpenEnhancements} />
        </Focusable>
      ) : null}
    </Focusable>
  );
};
