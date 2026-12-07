/**
 * The play bar's quiet missing-BIOS warning on the Core page (Windows): a small
 * gunmetal chip after the stats, shown only when `biosWarningShown` says a
 * required BIOS is missing. It names no file; pressing it opens Game Info's
 * Properties at the BIOS section. Styled by `corePageStyles.ts`
 * (`.romm-bios-warning`).
 */

import type { FC } from "react";
import { DialogButton } from "@decky/ui";
import { scrollToTop } from "../utils/scrollHelpers";

export const BIOS_WARNING_TEXT = "BIOS missing";
export const BIOS_WARNING_HINT = "This console needs its BIOS";

interface BiosWarningProps {
  onOpen: (anchor: HTMLElement | undefined) => void;
}

export const BiosWarning: FC<BiosWarningProps> = ({ onOpen }) => (
  <DialogButton
    className="romm-bios-warning"
    data-romm-bios-warning="true"
    title={BIOS_WARNING_HINT}
    aria-label={BIOS_WARNING_HINT}
    onFocus={scrollToTop}
    onClick={(e: { currentTarget: EventTarget | null }) =>
      onOpen(e.currentTarget instanceof HTMLElement ? e.currentTarget : undefined)
    }
  >
    <span className="romm-bios-warning-dot" aria-hidden="true" />
    <span className="romm-bios-warning-text">{BIOS_WARNING_TEXT}</span>
  </DialogButton>
);
