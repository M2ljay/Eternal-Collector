/**
 * GameInfoTab — the Game Info tab's own panes on a ROM game page, laid out as
 * Steam's Game Info: one panel with the cover, the description and the facts
 * ("Developer: …", "Release Date: …") beside it and a feature list on the right
 * (platform, players, achievements, cloud saves, controller), each row with
 * its line icon as Steam's list has under Core; then a row of buttons under it
 * (Steam: Store Page, DLC, Guides…; here Guides, which opens the Community tab
 * where the guides live, the controller layout, and Properties). Core's How long
 * to beat card follows it, placed by the panel. The technical details (the ROM
 * file, the emulator and BIOS, the save slots, updates and DLC) are not here:
 * they are in the Properties view (`romFileSection` is drawn there).
 *
 * Render only, from props — nothing here fetches. The panel streams state in as
 * its background reads land, so this pane is routinely open before the cover
 * and a stale metadata refresh arrive.
 *
 * CSS classes prefixed with `romm-panel-` / `romm-gi-` are injected separately by
 * styleInjector and, on the Core page, `utils/corePageStyles.ts`.
 */

import { FC, type ReactElement } from "react";
import { DialogButton, Focusable } from "@decky/ui";
import type { InstalledRom, RomMetadata } from "../types";
import { infoRow, section } from "./panelSection";
import { MONTHS } from "../utils/formatters";
import { playerCountLabel } from "../utils/pluralize";
import { FocusOnMountButton } from "./FocusOnMountButton";
import { GameFeatureIconSvg, type GameFeatureIcon } from "./gameInfoIcons";

interface GameInfoTabProps {
  appId: number;
  /** The RomM game name (distinct from the Steam shortcut hero title, which can differ). */
  romName: string;
  /** Region / Languages of the active version (ADR-0021) — an empty list hides its row. */
  regions: string[];
  languages: string[];
  metadata: RomMetadata | null;
  platformName: string;
  coverBase64?: string | null;
  raId?: number | null;
  saveSyncEnabled?: boolean;
  /** Opens another tab of the page (the guides live in Community). */
  onOpenTab?: (tab: string) => void;
  /** Opens the Properties view (the technical details). */
  onOpenProperties?: () => void;
  /** Whether the Properties button takes the focus as it shows (on the way back from that view). */
  focusProperties?: boolean;
}

/** Format a Unix timestamp (seconds) as a release date string (e.g. "15 Mar 2003") */
function formatReleaseDate(timestamp: number | null): string | null {
  if (!timestamp || timestamp <= 0) return null;
  const date = new Date(timestamp * 1000);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** A "Label: value" fact under the description, as Steam writes Developer / Publisher / Release Date. */
function fact(key: string, label: string, value: string): ReactElement {
  return (
    <div key={key} className="romm-gi-fact">
      <span className="romm-panel-label">{`${label}:`}</span> <span className="romm-panel-value">{value}</span>
    </div>
  );
}

/** The facts beside the description, in display order. */
export function gameFacts(props: GameInfoTabProps): ReactElement[] {
  const meta = props.metadata;
  const rows: ReactElement[] = [];
  if (meta && meta.companies.length > 0)
    rows.push(fact("companies", "Developer / Publisher", meta.companies.join(", ")));
  const releaseDate = meta ? formatReleaseDate(meta.first_release_date) : null;
  if (releaseDate) rows.push(fact("release-date", "Release Date", releaseDate));
  if (meta && meta.genres.length > 0) rows.push(fact("genres", "Genres", meta.genres.join(", ")));
  if (meta && meta.game_modes.length > 0) rows.push(fact("game-modes", "Game Modes", meta.game_modes.join(", ")));
  if (meta?.average_rating != null && meta.average_rating > 0)
    rows.push(fact("rating", "Rating", `${Math.round(meta.average_rating)}%`));
  if (props.regions.length > 0) rows.push(fact("regions", "Region", props.regions.join("/")));
  if (props.languages.length > 0) rows.push(fact("languages", "Languages", props.languages.join(", ")));
  return rows;
}

export interface GameFeature {
  key: string;
  icon: GameFeatureIcon;
  label: string;
}

/** The feature list on the right, in Steam's words (Single-Player, Achievements, Cloud Saves, Full Controller Support). */
export function gameFeatures(props: GameInfoTabProps): GameFeature[] {
  const features: GameFeature[] = [];
  if (props.platformName) features.push({ key: "platform", icon: "platform", label: props.platformName });
  const players = playerCountLabel(props.metadata?.player_count);
  const single = props.metadata?.player_count.trim() === "1";
  if (players) features.push({ key: "players", icon: single ? "player" : "players", label: players });
  if (props.raId) features.push({ key: "achievements", icon: "achievements", label: "Achievements" });
  if (props.saveSyncEnabled) features.push({ key: "save-sync", icon: "saveSync", label: "Cloud Saves" });
  features.push({ key: "controller", icon: "controller", label: "Full Controller Support" });
  return features;
}

/** The ROM File section of the Properties view — present only once the ROM is on disk. */
export function romFileSection(installed: boolean, installedRom: InstalledRom | null): ReactElement | null {
  if (!installed || !installedRom) return null;

  // A downloaded ROM the system cannot launch keeps its files and its row; only
  // the shortcut's launch command is withheld. This is the one place that says
  // so — without it the game simply never starts and nothing explains why.
  const noLaunchTargetNote = installedRom.launchable ? null : (
    <div key="no-launch-target" className="romm-panel-muted" style={{ marginTop: "4px" }}>
      {`Downloaded, but nothing here is a format ${installedRom.system} can launch — no launch ` +
        `command was set. The files are on disk; install them in the emulator to play.`}
    </div>
  );

  return section("rom-file", "ROM File", infoRow("filename", "Filename", installedRom.file_name), noLaunchTargetNote);
}

export const GameInfoTab: FC<GameInfoTabProps> = (props) => {
  const facts = gameFacts(props);
  const summary = props.metadata?.summary ?? "";
  const nothing = !summary && facts.length === 0 && !props.platformName;
  return (
    <div className="romm-game-info">
      {section(
        "about",
        null,
        <div key="gi-top" className="romm-gi-top">
          {props.coverBase64 ? (
            <img className="romm-gi-cover" alt="" src={`data:image/png;base64,${props.coverBase64}`} />
          ) : null}
          <div className="romm-gi-main">
            {props.romName ? <div className="romm-panel-rom-name">{props.romName}</div> : null}
            {summary ? <div className="romm-panel-summary">{summary}</div> : null}
            <div className="romm-gi-facts">{facts}</div>
            {nothing ? <div className="romm-panel-muted">No metadata available</div> : null}
          </div>
          <ul className="romm-gi-features">
            {gameFeatures(props).map((f) => (
              <li key={f.key} className="romm-gi-feature">
                <GameFeatureIconSvg icon={f.icon} />
                <span>{f.label}</span>
              </li>
            ))}
          </ul>
        </div>,
      )}
      <Focusable className="romm-gi-buttons" flow-children="row">
        {props.onOpenTab ? <DialogButton onClick={() => props.onOpenTab?.("community")}>Guides</DialogButton> : null}
        <DialogButton onClick={() => SteamClient.Apps.ShowControllerConfigurator(props.appId)}>
          Controller layout
        </DialogButton>
        {props.onOpenProperties ? (
          <FocusOnMountButton takeFocus={!!props.focusProperties} onClick={props.onOpenProperties}>
            Properties
          </FocusOnMountButton>
        ) : null}
      </Focusable>
    </div>
  );
};
