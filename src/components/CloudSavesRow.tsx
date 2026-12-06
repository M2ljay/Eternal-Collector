/**
 * The saves as a console shows them: one row in Your stuff ("Automatic cloud
 * sync · Synced 1 hour ago · Up to date"), and the same words in Activity's feed.
 * The slots, files, versions and conflicts behind it are in Game Info's
 * Properties view, which a press on the row opens.
 *
 * Render only, from the panel's state for the ROM it shows: nothing is read here.
 */

import type { FC } from "react";
import { DialogButton } from "@decky/ui";
import type { SaveStatus } from "../types";
import { core } from "../theme/coreTokens";
import { formatTimeAgoLong } from "../utils/formatters";

export type CloudSavesTone = "done" | "pending" | "problem" | "quiet";

export interface CloudSavesSummary {
  /** When the saves last synced ("Synced 1 hour ago"); null when nothing says. */
  when: string | null;
  /** Where the saves stand ("Up to date", "Conflict", …). */
  state: string;
  tone: CloudSavesTone;
}

/** The pending labels the backend sends (`domain/save_status.py`), in words that name no server. */
const PENDING: Record<string, string> = {
  "Local changes": "Waiting to upload",
  "Server newer": "Newer save in the cloud",
};

function syncedWhen(status: SaveStatus): string | null {
  const display = status.save_sync_display;
  const at = display?.last_sync_check_at ?? status.last_sync_check_at;
  const ago = at ? formatTimeAgoLong(at) : null;
  if (ago) return `Synced ${ago}`;
  return display?.label === "Just now" ? "Synced just now" : null;
}

/**
 * Where this ROM's saves stand, from the backend's resolved display: a conflict
 * first, then synced, waiting, unreachable or none. Null status is "Not checked
 * yet", never a claim.
 */
export function cloudSavesSummary(status: SaveStatus | null, conflictCount: number): CloudSavesSummary {
  if (!status) return { when: null, state: "Not checked yet", tone: "quiet" };
  const display = status.save_sync_display;
  if (conflictCount > 0 || display?.status === "conflict")
    return { when: syncedWhen(status), state: "Conflict", tone: "problem" };
  switch (display?.status) {
    case "synced":
      if (display.label === "Not synced") return { when: null, state: "Not synced yet", tone: "pending" };
      return { when: syncedWhen(status), state: "Up to date", tone: "done" };
    case "pending":
      return {
        when: syncedWhen(status),
        state: PENDING[display.label ?? ""] ?? "Waiting to sync",
        tone: "pending",
      };
    default:
      if (display?.label === "Server unreachable") return { when: null, state: "Cloud unreachable", tone: "problem" };
      return { when: null, state: "No saves yet", tone: "quiet" };
  }
}

/** The tone's colour: Core's success green for done, amber for waiting, crimson text for a problem. */
export function cloudSavesColor(tone: CloudSavesTone): string {
  switch (tone) {
    case "done":
      return core.success;
    case "pending":
      return core.warning;
    case "problem":
      return core.crimsonText;
    default:
      return core.hint;
  }
}

/** The summary as one line: "Synced 1 hour ago · Up to date". */
export function cloudSavesLine(summary: CloudSavesSummary): string {
  return summary.when ? `${summary.when} · ${summary.state}` : summary.state;
}

interface CloudSavesRowProps {
  saveStatus: SaveStatus | null;
  conflictCount: number;
  /** Opens the save details (Game Info's Properties). */
  onOpenDetails: () => void;
}

/** Your stuff's saves: one wide row; A opens the details. */
export const CloudSavesRow: FC<CloudSavesRowProps> = ({ saveStatus, conflictCount, onOpenDetails }) => {
  const summary = cloudSavesSummary(saveStatus, conflictCount);
  return (
    <DialogButton className="romm-cloud-row" onClick={onOpenDetails} aria-label="Cloud saves: open save details">
      <span className="romm-cloud-label">Automatic cloud sync</span>
      {summary.when ? <span className="romm-cloud-when">{summary.when}</span> : null}
      <span className="romm-cloud-state" style={{ color: cloudSavesColor(summary.tone) }}>
        {summary.state}
      </span>
      <span className="romm-cloud-details">Details</span>
    </DialogButton>
  );
};
