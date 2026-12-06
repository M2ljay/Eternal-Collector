/**
 * The Community tab of a ROM game page, in the role Steam's Community tab has
 * (guides, discussions, the Workshop): one row of four cards, as Steam's
 * Community cards are laid out — Walkthrough & Guides (a GameFAQs search),
 * Video Walkthrough (a YouTube search for the game and console), Achievements
 * Hub (the RetroAchievements game page, for a game it knows) and Enhancements
 * (the Mods tab, or The Collector's Mods panel without Forge). The guides open
 * in Steam's browser. This tab is the one place the page offers guides (Game
 * Info's Guides button opens it). What Steam shows there and a ROM cannot have
 * (discussions, the Workshop) is left out.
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
  /** Opens the game's mods; null hides the Enhancements card. */
  onOpenEnhancements?: (() => void) | null;
}

/** Each card's art: a dark gradient (the owner's choice for these cards), tinted per card. */
export const CARD_ART = {
  guides: "linear-gradient(135deg, #2B3440 0%, #151A20 60%, #0B0D10 100%)",
  video: "linear-gradient(135deg, #3A2328 0%, #1A1215 60%, #0B0D10 100%)",
  achievements: "linear-gradient(135deg, #3A3322 0%, #1B1812 60%, #0B0D10 100%)",
  enhancements: "linear-gradient(135deg, #22333A 0%, #121A1D 60%, #0B0D10 100%)",
} as const;

/** A card as Steam draws its Community cards: art, then a kicker over the title and a line about it; A opens it. */
const CommunityCard: FC<{ art: string; kicker: string; title: string; note: string; onOpen: () => void }> = ({
  art,
  kicker,
  title,
  note,
  onOpen,
}) => (
  <DialogButton className="romm-community-card" onClick={onOpen}>
    <div className="romm-community-art" style={{ background: art }} aria-hidden="true" />
    <div className="romm-community-kicker">{kicker}</div>
    <div className="romm-community-title">{title}</div>
    <div className="romm-community-note">{note}</div>
  </DialogButton>
);

export const CommunityPane: FC<CommunityPaneProps> = ({ romId, raId, name, platformName, onOpenEnhancements }) => {
  const [gameUrl, setGameUrl] = useState<string | null>(null);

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

  const faqs = gameFaqsUrl(name);
  const game = platformName ? `${name} (${platformName})` : name;

  return (
    <div data-romm="true">
      <div className="romm-core-section">
        <div className="romm-core-heading">Guides & Enhancements</div>
        <Focusable className="romm-community-cards" flow-children="row">
          {faqs ? (
            <CommunityCard
              art={CARD_ART.guides}
              kicker="GameFAQs"
              title="Walkthrough & Guides"
              note={`Walkthroughs, FAQs and maps for ${game}`}
              onOpen={() => openGuide(faqs)}
            />
          ) : null}
          {name ? (
            <CommunityCard
              art={CARD_ART.video}
              kicker="YouTube"
              title="Video Walkthrough"
              note={`Watch ${game} played through`}
              onOpen={() => openWalkthrough(name, platformName)}
            />
          ) : null}
          {gameUrl ? (
            <CommunityCard
              art={CARD_ART.achievements}
              kicker="RetroAchievements"
              title="Achievements Hub"
              note="Achievements, leaderboards and players"
              onOpen={() => openRetroAchievementsPage(gameUrl)}
            />
          ) : null}
          {onOpenEnhancements ? (
            <CommunityCard
              art={CARD_ART.enhancements}
              kicker="Mods"
              title="Enhancements"
              note="Texture packs, cheats and patches"
              onOpen={onOpenEnhancements}
            />
          ) : null}
        </Focusable>
        {name ? null : <div className="romm-core-empty">{"No guides without the game's name."}</div>}
      </div>
    </div>
  );
};
