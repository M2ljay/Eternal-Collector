import { ConfirmModal, showModal } from "@decky/ui";
import type { MissingBiosChoice, MissingBiosQuestion } from "../utils/biosGate";

export const MISSING_BIOS_TITLE = "BIOS missing";

/** The question's words: what is missing and the way to fix it, in Core's voice. */
export function missingBiosDescription(question: MissingBiosQuestion): string {
  const files = question.missingFiles.length > 0 ? ` (${question.missingFiles.slice(0, 3).join(", ")})` : "";
  if (question.canDownload) {
    return `This console needs its BIOS${files} to start games. Download it from RomM now, or play anyway.`;
  }
  return (
    `This console needs its BIOS${files}, and RomM doesn't have it. Add the BIOS files to this console's ` +
    "Firmware in RomM, then press Download BIOS on the game page. You can play anyway, but the game may not start."
  );
}

/**
 * The launch gate's BIOS question (`utils/biosGate.ts`), shared by the Play
 * button and the global watcher. Resolves "download" (offered only when RomM
 * has BIOS files for the console), "play" (Play anyway) or "cancel" (Cancel,
 * and outside-click / X, which `ConfirmModal` routes through `onCancel`).
 */
export function showMissingBiosModal(question: MissingBiosQuestion): Promise<MissingBiosChoice> {
  return new Promise<MissingBiosChoice>((resolve) => {
    showModal(
      question.canDownload ? (
        <ConfirmModal
          strTitle={MISSING_BIOS_TITLE}
          strDescription={missingBiosDescription(question)}
          strOKButtonText="Download BIOS"
          strMiddleButtonText="Play anyway"
          strCancelButtonText="Cancel"
          onOK={() => resolve("download")}
          onMiddleButton={() => resolve("play")}
          onCancel={() => resolve("cancel")}
        />
      ) : (
        <ConfirmModal
          strTitle={MISSING_BIOS_TITLE}
          strDescription={missingBiosDescription(question)}
          strOKButtonText="Play anyway"
          strCancelButtonText="Cancel"
          onOK={() => resolve("play")}
          onCancel={() => resolve("cancel")}
        />
      ),
    );
  });
}
