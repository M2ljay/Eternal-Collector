/**
 * Conditional banner shown when RetroArch's save-sort flags have changed and
 * existing local saves need to be relocated. Pure renderer — the parent owns
 * the in-flight `migrating` flag and the result message; this section only
 * dispatches user intent (migrate / dismiss) back upstream.
 */

import { FC } from "react";
import { PanelSection, PanelSectionRow } from "@decky/ui";
import { KitButtonItem, KitField } from "../KitParts";
import type { SaveSortMigrationStatus } from "../../types";
import { sortLabel } from "./helpers";
import { core, tint } from "../../theme/coreTokens";

interface SaveSortMigrationSectionProps {
  migration: SaveSortMigrationStatus;
  migrating: boolean;
  result: string;
  onMigrate: () => void;
  onDismiss: () => void;
}

export const SaveSortMigrationSection: FC<SaveSortMigrationSectionProps> = ({
  migration,
  migrating,
  result,
  onMigrate,
  onDismiss,
}) => {
  return (
    <PanelSection title="Save Sort Migration">
      <PanelSectionRow>
        <div
          style={{
            padding: "8px 12px",
            backgroundColor: tint(core.warning, 0.15),
            borderLeft: `3px solid ${core.warning}`,
            borderRadius: "4px",
          }}
        >
          <div style={{ fontSize: "13px", fontWeight: "bold", color: core.warning, marginBottom: "6px" }}>
            {"⚠️"} RetroArch save sorting changed
          </div>
          {migration.old_settings && (
            <div style={{ fontSize: "12px", color: core.steel, marginBottom: "4px" }}>
              From: {sortLabel(migration.old_settings)}
            </div>
          )}
          {migration.new_settings && (
            <div style={{ fontSize: "12px", color: core.steel, marginBottom: "4px" }}>
              To: {sortLabel(migration.new_settings)}
            </div>
          )}
          <div style={{ fontSize: "12px", color: core.text }}>{migration.saves_count ?? 0} save file(s) to migrate</div>
        </div>
      </PanelSectionRow>
      <PanelSectionRow>
        <KitButtonItem layout="below" disabled={migrating} onClick={onMigrate}>
          {migrating ? "Migrating..." : "Migrate Save Files"}
        </KitButtonItem>
      </PanelSectionRow>
      <PanelSectionRow>
        <KitButtonItem layout="below" disabled={migrating} onClick={onDismiss}>
          Dismiss (I migrated manually)
        </KitButtonItem>
      </PanelSectionRow>
      {result && (
        <PanelSectionRow>
          <KitField label={result} />
        </PanelSectionRow>
      )}
    </PanelSection>
  );
};
