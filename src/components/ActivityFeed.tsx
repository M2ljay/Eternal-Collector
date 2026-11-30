/**
 * The Activity tab's two sections on a ROM game page, in the place and order of
 * Steam's: "Post-Game Summary" (the last session's day and the time played, from
 * Steam's own overview of the shortcut) and "Activity" (the RetroAchievements
 * progress with the way to the whole list, then a feed of the latest unlocks and
 * the save-sync state). Steam's friend post box and news have no ROM counterpart
 * and are left out rather than imitated.
 *
 * Render only: nothing here fetches. The achievements digest comes from
 * `AchievementsTab` (placement "summary"), which owns that load and draws this
 * component through its `renderSummary` prop.
 */

import type { FC } from "react";
import { DialogButton, Focusable } from "@decky/ui";
import type { SaveStatus } from "../types";
import type { AchievementDigest } from "./AchievementsTab";
import { formatLastPlayed, formatPlaytime, formatTimeAgo } from "../utils/formatters";

interface ActivityFeedProps {
  appId: number;
  saveSyncEnabled: boolean;
  saveStatus: SaveStatus | null;
  digest: AchievementDigest | null;
  onViewAll: () => void;
}

interface FeedRow {
  key: string;
  label: string;
  text: string;
}

/** The save-sync line: the backend's label, else the time since the last check; null while save sync is off or unread. */
export function saveSyncFeedText(enabled: boolean, status: SaveStatus | null): string | null {
  if (!enabled || !status) return null;
  const display = status.save_sync_display;
  if (display?.label) return display.label;
  const at = display?.last_sync_check_at ?? status.last_sync_check_at;
  const ago = at ? formatTimeAgo(at) : null;
  return ago ? `Checked with RomM ${ago}` : null;
}

/** The feed: the latest unlocks (newest first), then the save-sync state. */
export function feedRows(
  digest: AchievementDigest | null,
  saveSyncEnabled: boolean,
  saveStatus: SaveStatus | null,
): FeedRow[] {
  const rows: FeedRow[] = (digest?.latest ?? []).map((u) => ({
    key: `unlock-${u.id}`,
    label: u.date.slice(0, 10) || "Unlocked",
    text: `Unlocked ${u.title}${u.hardcore ? " (hardcore)" : ""}`,
  }));
  const sync = saveSyncFeedText(saveSyncEnabled, saveStatus);
  if (sync) rows.push({ key: "save-sync", label: "Save sync", text: sync });
  return rows;
}

/** Steam's overview of the shortcut, or null where Steam's app store is not there (outside Steam). */
function steamOverview(appId: number): { rt_last_time_played?: number; minutes_playtime_forever?: number } | null {
  const store = (globalThis as { appStore?: typeof appStore }).appStore;
  return store?.GetAppOverviewByAppID(appId) ?? null;
}

export const ActivityFeed: FC<ActivityFeedProps> = ({ appId, saveSyncEnabled, saveStatus, digest, onViewAll }) => {
  const overview = steamOverview(appId);
  const last = overview?.rt_last_time_played ?? 0;
  const minutes = overview?.minutes_playtime_forever ?? 0;
  const rows = feedRows(digest, saveSyncEnabled, saveStatus);
  const pct = digest && digest.total > 0 ? Math.round((digest.earned / digest.total) * 100) : 0;
  return (
    <>
      {last > 0 ? (
        <div className="romm-core-section romm-post-game" data-romm="true">
          <div className="romm-core-heading">Post-Game Summary</div>
          <div className="romm-core-panel">
            <div className="romm-post-game-day">{formatLastPlayed(last)}</div>
            {minutes > 0 ? (
              <div className="romm-feed-text">{`You've played for ${formatPlaytime(minutes)}`}</div>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="romm-core-section romm-activity-feed" data-romm="true">
        <div className="romm-core-heading">Activity</div>
        <Focusable className="romm-core-panel" flow-children="down">
          {digest ? (
            <div className="romm-cheevo-summary romm-core-panel-strip">
              <span className="romm-cheevo-summary-text">
                {`You've unlocked ${digest.earned}/${digest.total} `}
                <span className="romm-cheevo-summary-sub">{`(${pct}%)`}</span>
              </span>
              <div className="romm-cheevo-progress-bar">
                <div className="romm-cheevo-progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <DialogButton style={{ width: "auto", minWidth: "160px" }} onClick={onViewAll}>
                View all achievements
              </DialogButton>
            </div>
          ) : null}
          {rows.map((r) => (
            <div key={r.key} className="romm-feed-row">
              <span className="romm-core-label">{r.label}</span>
              <span className="romm-feed-text">{r.text}</span>
            </div>
          ))}
          {rows.length === 0 && !digest ? (
            <div className="romm-core-empty">Nothing yet: play the game to start its history.</div>
          ) : null}
        </Focusable>
      </div>
    </>
  );
};
