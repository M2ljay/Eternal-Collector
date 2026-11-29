/**
 * GameInfoTab — the details pane of the ROM page's Game Info tab: the
 * descriptive rows about the game, and the ROM File section underneath. The
 * game's summary is Activity's (`GameSummary`), and its cover is in Your stuff.
 *
 * Render only, from props — nothing here fetches. The panel streams state in as
 * its background reads land, so this pane is routinely open before the cover,
 * the installed-rom record and a stale metadata refresh arrive.
 *
 * CSS classes prefixed with `romm-panel-` are injected separately by
 * styleInjector.
 */

import { FC, type ReactElement } from "react";
import type { InstalledRom, RomMetadata } from "../types";
import { infoRow, section } from "./panelSection";
import { MONTHS } from "../utils/formatters";

interface GameInfoTabProps {
  /** The RomM game name (distinct from the Steam shortcut hero title, which can differ). */
  romName: string;
  /** Region / Languages of the active version (ADR-0021) — an empty list hides its row. */
  regions: string[];
  languages: string[];
  metadata: RomMetadata | null;
  platformName: string;
  installed: boolean;
  installedRom: InstalledRom | null;
  /** The emulator or core the game launches with; null hides the row (the BIOS pane names it then). */
  emulatorLabel?: string | null;
}

/** Format a Unix timestamp (seconds) as a release date string (e.g. "15 Mar 2003") */
function formatReleaseDate(timestamp: number | null): string | null {
  if (!timestamp || timestamp <= 0) return null;
  const date = new Date(timestamp * 1000);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** The rows a RomM metadata record contributes, in display order. */
function metadataRows(meta: RomMetadata, platformName: string): ReactElement[] {
  const rows: ReactElement[] = [];

  if (platformName) {
    rows.push(infoRow("platform", "Platform", platformName));
  }

  if (meta.companies.length > 0) {
    rows.push(infoRow("companies", "Developer / Publisher", meta.companies.join(", ")));
  }

  if (meta.genres.length > 0) {
    rows.push(
      <div key="genres" className="romm-panel-info-row">
        <span className="romm-panel-label">Genres</span>
        <div className="romm-panel-tags">
          {meta.genres.map((g) => (
            <span key={g} className="romm-panel-tag">
              {g}
            </span>
          ))}
        </div>
      </div>,
    );
  }

  const releaseDate = formatReleaseDate(meta.first_release_date);
  if (releaseDate) {
    rows.push(infoRow("release-date", "Release Date", releaseDate));
  }

  if (meta.game_modes.length > 0) {
    rows.push(infoRow("game-modes", "Game Modes", meta.game_modes.join(", ")));
  }

  if (meta.player_count) {
    rows.push(infoRow("players", "Players", meta.player_count));
  }

  if (meta.average_rating != null && meta.average_rating > 0) {
    rows.push(infoRow("rating", "Rating", `${Math.round(meta.average_rating)}%`));
  }

  return rows;
}

/** Every descriptive row the pane shows, in display order. */
function gameInfoRows(props: GameInfoTabProps): ReactElement[] {
  const rows: ReactElement[] = [];

  if (props.romName) {
    rows.push(
      <div key="rom-name" className="romm-panel-rom-name">
        {props.romName}
      </div>,
    );
  }

  if (props.regions.length > 0) {
    rows.push(infoRow("regions", "Region", props.regions.join("/")));
  }
  if (props.languages.length > 0) {
    rows.push(infoRow("languages", "Languages", props.languages.join(", ")));
  }

  if (props.metadata) {
    rows.push(...metadataRows(props.metadata, props.platformName));
  } else if (props.platformName) {
    // No metadata — still show platform
    rows.push(infoRow("platform", "Platform", props.platformName));
  }

  if (props.emulatorLabel) {
    rows.push(infoRow("emulator", "Emulator", props.emulatorLabel));
  }

  // "No metadata available" fires only when NO descriptive row was added (name,
  // region/languages, metadata, platform or emulator) — a plain count of the rows above.
  if (rows.length === 0) {
    rows.push(
      <div key="no-meta" className="romm-panel-muted">
        No metadata available
      </div>,
    );
  }

  return rows;
}

/** The ROM File section — present only once the ROM is on disk. */
function romFileSection(installed: boolean, installedRom: InstalledRom | null): ReactElement | null {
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

export const GameInfoTab: FC<GameInfoTabProps> = (props) => (
  <div>
    {section("game-info", null, ...gameInfoRows(props))}
    {romFileSection(props.installed, props.installedRom)}
  </div>
);

/** The game's description from RomM, in the Activity tab under the cards. */
export const GameSummary: FC<{ metadata: RomMetadata | null }> = ({ metadata }) =>
  metadata?.summary ? <div className="romm-panel-summary">{metadata.summary}</div> : null;
