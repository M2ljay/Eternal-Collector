/**
 * The Community tab of a ROM game page, in the role Steam's Community tab has
 * (guides, discussions, the Workshop): a Guides section — GameFAQs and a YouTube
 * walkthrough search for the game, and for a RetroAchievements game its guide
 * and its page — opened in Steam's browser. What Steam shows there and a ROM
 * cannot have (discussions, the Workshop, RetroAchievements leaderboards) is
 * named in one quiet line instead of an empty section.
 *
 * The panel keys it by the ROM, so the RetroAchievements links it reads belong
 * to the ROM they were read for: a version switch remounts it.
 */

import { useEffect, useState, type FC } from "react";
import { DialogButton, Focusable } from "@decky/ui";
import { debugLog, getAchievementGameLinks } from "../api/backend";
import { openRetroAchievementsPage } from "../utils/achievementJournal";
import { gameFaqsUrl, openGuide, openWalkthrough } from "../utils/romGuides";
import { detach } from "../utils/detach";

interface CommunityPaneProps {
  romId: number;
  raId: number | null;
  name: string;
  platformName: string;
}

interface RaLinks {
  gameUrl: string;
  guideUrl: string | null;
}

/** A guide as Steam draws its Community Guide card: the source over the title and a line about it; A opens it. */
const GuideCard: FC<{ source: string; title: string; note: string; onOpen: () => void }> = ({
  source,
  title,
  note,
  onOpen,
}) => (
  <DialogButton className="romm-core-card romm-guide-card" onClick={onOpen}>
    <div className="romm-core-card-title">{source}</div>
    <div className="romm-core-card-value">{title}</div>
    <div className="romm-core-card-note">{note}</div>
  </DialogButton>
);

export const CommunityPane: FC<CommunityPaneProps> = ({ romId, raId, name, platformName }) => {
  const [raLinks, setRaLinks] = useState<RaLinks | null>(null);

  useEffect(() => {
    if (!raId) return;
    let cancelled = false;
    const load = async () => {
      try {
        const answer = await getAchievementGameLinks(romId);
        if (!cancelled && answer.success) setRaLinks({ gameUrl: answer.game_url, guideUrl: answer.guide_url });
      } catch (e) {
        detach(debugLog(`Failed to load RetroAchievements links: ${e}`));
      }
    };
    detach(load());
    return () => {
      cancelled = true;
    };
  }, [romId, raId]);

  const faqs = gameFaqsUrl(name);
  const game = platformName ? `${name} (${platformName})` : name;

  return (
    <div data-romm="true">
      <div className="romm-core-section">
        <div className="romm-core-heading">Guides</div>
        <Focusable className="romm-core-cards" flow-children="row">
          {faqs ? (
            <GuideCard
              source="GameFAQs"
              title={`${game} guides`}
              note="Walkthroughs, FAQs and maps"
              onOpen={() => openGuide(faqs)}
            />
          ) : null}
          {name ? (
            <GuideCard
              source="YouTube"
              title={`${game} walkthrough`}
              note="Video walkthroughs"
              onOpen={() => openWalkthrough(name, platformName)}
            />
          ) : null}
          {raLinks?.guideUrl ? (
            <GuideCard
              source="RetroAchievements"
              title="Achievement guide"
              note="How to unlock each achievement"
              onOpen={() => openRetroAchievementsPage(raLinks.guideUrl ?? "")}
            />
          ) : null}
          {raLinks ? (
            <GuideCard
              source="RetroAchievements"
              title="Game page"
              note="Achievements, leaderboards and players"
              onOpen={() => openRetroAchievementsPage(raLinks.gameUrl)}
            />
          ) : null}
        </Focusable>
        {name ? null : <div className="romm-core-empty">{"No guides without the game's name."}</div>}
      </div>
      <div className="romm-core-section">
        <div className="romm-core-empty romm-community-note">
          {"Discussions and the Workshop are Steam's alone; RetroAchievements leaderboards and Play Retro Games Club " +
            "picks are not on ROM pages yet."}
        </div>
      </div>
    </div>
  );
};
