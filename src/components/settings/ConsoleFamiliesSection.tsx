/**
 * The RomM platform-name check on the settings page: the RomM platforms Core's
 * console-family mapping does not recognise, each a row whose button cycles its
 * family (PlayStation, Nintendo, Sega, Xbox, Retro), with the warning line in
 * Core's words above them while any still sits in Retro unchosen. Nothing shows
 * when every platform is recognised. Pure renderer: the parent owns the
 * platform list, the picks and the save (`save_platform_family`).
 */

import { FC } from "react";
import { DialogButton, PanelSection, PanelSectionRow } from "@decky/ui";
import { KitField } from "../KitParts";
import { FAMILY_NAMES, core, type ConsoleFamily } from "../../theme/coreTokens";
import {
  nextFamily,
  platformFamilyDescription,
  platformFamilyRows,
  platformFamilyWarning,
} from "../../utils/platformFamilyCheck";

export const CONSOLE_FAMILIES_TITLE = "Console families";

interface ConsoleFamiliesSectionProps {
  platforms: readonly { slug: string; name: string }[];
  picks: Readonly<Record<string, string>>;
  onPick: (slug: string, family: ConsoleFamily) => void;
}

export const ConsoleFamiliesSection: FC<ConsoleFamiliesSectionProps> = ({ platforms, picks, onPick }) => {
  const rows = platformFamilyRows(platforms, picks);
  if (rows.length === 0) return null;
  const warning = platformFamilyWarning(rows);
  return (
    <PanelSection title={CONSOLE_FAMILIES_TITLE}>
      {warning ? (
        <PanelSectionRow>
          <div
            role="status"
            data-romm-platform-warning="true"
            style={{ color: core.crimsonText, fontSize: "13px", lineHeight: 1.45, padding: "4px 0 8px" }}
          >
            {warning}
          </div>
        </PanelSectionRow>
      ) : null}
      {rows.map((row) => (
        <PanelSectionRow key={row.slug}>
          <KitField label={row.name} description={platformFamilyDescription(row)}>
            <DialogButton
              data-romm-platform-family={row.slug}
              style={{ minWidth: "auto", width: "auto" }}
              onClick={() => onPick(row.slug, nextFamily(row.family))}
            >
              {FAMILY_NAMES[row.family]}
            </DialogButton>
          </KitField>
        </PanelSectionRow>
      ))}
    </PanelSection>
  );
};
