/**
 * The launch gate's BIOS step: before a ROM starts, the BIOS its console's
 * active core needs is checked with The Collector's own BIOS answer
 * (`get_bios_status`), and a missing one is put to the user — never a silent
 * block, never a silent launch on a console that cannot boot.
 *
 * Pure decision flow: every side effect (the BIOS answer, the download, the
 * question, the toast, the log) is injected, so both launch surfaces (the Play
 * button and the global watcher) share it and the tests drive it with stubs.
 */

import type { BiosAnswer } from "../api/backend";

/** What the question shows: whether RomM has BIOS files The Collector can download for this console. */
export interface MissingBiosQuestion {
  /** RomM holds at least one BIOS file for this console. */
  canDownload: boolean;
  /** The required files still missing, by name (empty when the answer lists none). */
  missingFiles: string[];
}

export type MissingBiosChoice = "download" | "play" | "cancel";

export interface BiosGateDeps {
  getBiosStatus: (romId: number) => Promise<BiosAnswer>;
  downloadRequiredFirmware: (
    platformSlug: string,
  ) => Promise<{ success: boolean; downloaded?: number; message?: string }>;
  ask: (question: MissingBiosQuestion) => Promise<MissingBiosChoice>;
  toast: (body: string) => void;
  log: (message: string) => void;
}

/** The most "Download BIOS" rounds one launch offers before only Play anyway and Cancel remain. */
export const MAX_BIOS_DOWNLOAD_ROUNDS = 2;

export const BIOS_DOWNLOADED_TOAST = "BIOS downloaded";
export const BIOS_DOWNLOAD_FAILED_TOAST = "BIOS download failed";

/** The required files the answer says are missing, by name. */
function missingRequiredFiles(answer: BiosAnswer): string[] {
  const files = answer.bios_status?.files ?? [];
  return files.filter((f) => f.required && !f.downloaded).map((f) => f.file_name);
}

/**
 * Whether *answer* says a BIOS the console needs is not on disk: the same rule
 * as the play bar's quiet warning (`biosWarningShown`) — `missing` or
 * `partial`, for a core that needs one. An answer that carries no verdict
 * (`bios_status_unknown`, no status) is never a missing BIOS.
 */
export function biosMissing(answer: BiosAnswer | null | undefined): boolean {
  if (!answer || answer.bios_status_unknown) return false;
  const status = answer.bios_status;
  if (!status || status.needs_bios === false) return false;
  return answer.bios_level === "missing" || answer.bios_level === "partial";
}

/**
 * Check the BIOS for *romId* before it launches. Answers `true` to go on with
 * the launch and `false` when the user chose Cancel.
 *
 * Fails open: a BIOS answer that cannot be read (a thrown callable) lets the
 * launch go on, logged, because the BIOS step must never trap a game that
 * might well boot. A missing BIOS is always asked, never decided silently;
 * "download" fetches the required files from RomM and checks again.
 */
export async function checkBiosBeforeLaunch(romId: number, deps: BiosGateDeps): Promise<boolean> {
  let answer: BiosAnswer;
  try {
    answer = await deps.getBiosStatus(romId);
  } catch (e) {
    deps.log(`BIOS check before launch failed (launching): ${e}`);
    return true;
  }
  let rounds = 0;
  while (biosMissing(answer)) {
    const slug = answer.bios_status?.platform_slug ?? "";
    const canDownload = slug !== "" && (answer.bios_status?.server_count ?? 0) > 0 && rounds < MAX_BIOS_DOWNLOAD_ROUNDS;
    const choice = await deps.ask({ canDownload, missingFiles: missingRequiredFiles(answer) });
    if (choice === "cancel") return false;
    if (choice === "play" || !canDownload) return choice === "play";
    rounds += 1;
    try {
      const result = await deps.downloadRequiredFirmware(slug);
      deps.toast(result.success ? BIOS_DOWNLOADED_TOAST : result.message || BIOS_DOWNLOAD_FAILED_TOAST);
    } catch (e) {
      deps.log(`BIOS download before launch failed: ${e}`);
      deps.toast(BIOS_DOWNLOAD_FAILED_TOAST);
    }
    try {
      answer = await deps.getBiosStatus(romId);
    } catch (e) {
      deps.log(`BIOS re-check after download failed (launching): ${e}`);
      return true;
    }
  }
  return true;
}
