/**
 * The Collector's settings: the RetroAchievements Web API key that powers the
 * unlock timeline, cross-game goal checks and the achievements bridge, and
 * "Show achievements in Core". Pure renderer: the parent owns the values and the
 * saves; the key is shown masked and entered through RaWebApiModal.
 */

import { FC } from "react";
import { DialogButton, Focusable, PanelSection, PanelSectionRow, showModal } from "@decky/ui";
import { KitField, KitToggleField } from "../KitParts";
import { RaWebApiModal } from "./RaWebApiModal";

export interface RaWebApiSettingsProps {
  username: string;
  /** Whether a key is stored (the frontend only ever sees the mask). */
  configured: boolean;
  onVerify: (username: string, key: string) => Promise<{ success: boolean; message: string }>;
  onSave: (username: string, key: string) => Promise<{ success: boolean; message?: string }>;
  onClear: () => void;
}

export interface ShowInCoreSettingsProps {
  checked: boolean;
  onChange: (value: boolean) => void;
}

interface CollectorSectionProps {
  raWebApi?: RaWebApiSettingsProps;
  showInCore?: ShowInCoreSettingsProps;
}

export const CollectorSection: FC<CollectorSectionProps> = ({ raWebApi, showInCore }) => (
  <PanelSection title="The Collector">
    {showInCore ? (
      <PanelSectionRow>
        <KitToggleField
          label="Show achievements in Core"
          description="RetroAchievements unlocks pop up as Core's own notifications, and the emulators' own pop-ups and sounds are turned off while they are closed. Tracking and hardcore stay as they are."
          checked={showInCore.checked}
          onChange={showInCore.onChange}
        />
      </PanelSectionRow>
    ) : null}
    {raWebApi ? (
      <PanelSectionRow>
        <KitField
          label="RetroAchievements Web API"
          description={
            raWebApi.configured
              ? `${raWebApi.username} · key ••••`
              : "Not configured. Needed for the unlock timeline and goal checks."
          }
        >
          <Focusable flow-children="horizontal" style={{ display: "flex", gap: "6px" }}>
            <DialogButton
              style={{ minWidth: "auto", width: "auto" }}
              onClick={() =>
                showModal(
                  <RaWebApiModal
                    initialUsername={raWebApi.username}
                    hasStoredKey={raWebApi.configured}
                    onVerify={raWebApi.onVerify}
                    onSave={raWebApi.onSave}
                  />,
                )
              }
            >
              Edit
            </DialogButton>
            {raWebApi.configured ? (
              <DialogButton style={{ minWidth: "auto", width: "auto" }} onClick={raWebApi.onClear}>
                Remove
              </DialogButton>
            ) : null}
          </Focusable>
        </KitField>
      </PanelSectionRow>
    ) : null}
  </PanelSection>
);
