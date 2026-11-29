/**
 * Eternal Core's parts on the ROM game page: the Favorite star in the play bar
 * and the How long to beat card at the end of Game Info, drawn from the
 * components Core publishes (`utils/coreGameView.ts`), and the Community pane.
 *
 * Core's components come from another plugin's bundle, so each renders inside
 * its own error boundary (the one extensions get), keyed by the ROM: a throw
 * hides that part and is logged, and the next ROM gets a fresh try. Without
 * Core nothing is drawn: the page has no star and no card, as on a Steam page
 * without Core.
 */

import type { FC } from "react";
import { ExtensionBoundary } from "./GamePageExtensions";
import { coreGameView } from "../utils/coreGameView";

export const CoreFavoriteStar: FC<{ appId: number; romId: number }> = ({ appId, romId }) => {
  const Favorite = coreGameView()?.FavoriteButton;
  if (!Favorite) return null;
  return (
    <ExtensionBoundary key={`core.favorite:${romId}`} extensionId="core.favorite">
      <Favorite appId={appId} />
    </ExtensionBoundary>
  );
};

export const CoreHltbGameInfo: FC<{ appId: number; romId: number; name: string }> = ({ appId, romId, name }) => {
  const Card = coreGameView()?.HowLongToBeat;
  if (!Card || !name) return null;
  return (
    <div className="romm-core-hltb-info" data-romm="true">
      <ExtensionBoundary key={`core.hltb.info:${romId}`} extensionId="core.hltb.info">
        <Card appId={appId} name={name} rom={true} placement="info" />
      </ExtensionBoundary>
    </div>
  );
};

/**
 * The Community tab. The Collector has nothing of its own to show here yet:
 * RomM serves no RetroAchievements leaderboards, and the Play Retro Games Club
 * lives on Core's Home. The line says so rather than leave the tab blank.
 */
export const CommunityPane: FC = () => (
  <div key="tab-community" className="romm-panel-muted romm-community-note" data-romm="true">
    RetroAchievements leaderboards and the Play Retro Games Club are not on ROM pages yet.
  </div>
);
