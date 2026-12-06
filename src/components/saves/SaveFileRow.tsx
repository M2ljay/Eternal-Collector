/**
 * Renderer for a single tracked save file row in an active slot. Builds the
 * header (filename + size + status badge), info rows (last synced / updated /
 * server save), and the conflict banner; no I/O, no state.
 *
 * The rows speak as the console does: this machine is "This PC", an emulator
 * goes by its name, and neither RomM's save id nor the local path is shown. Both
 * stay on the row's header as `data-save-id` / `data-local-path` for diagnostics, and in
 * the `get_save_status` answer the row is drawn from.
 */

import type { ReactElement } from "react";
import { DialogButton } from "@decky/ui";
import type { SaveFileStatus, SyncConflict } from "../../types";
import { scrollFocusedToCenter } from "../../utils/scrollHelpers";
import { formatBytes, formatTimestamp } from "../../utils/formatters";
import { formatAttributionSegment, formatRelativeTime, pickLastSyncer, statusLabel } from "./helpers";
import { emulatorDisplayName } from "../../utils/emulatorNames";
import { core } from "../../theme/coreTokens";

// In em, so the column grows with the text: the ROM page sets these rows in 16px, where 88px wrapped "Last synced:".
export const LABEL_WIDTH = "8.5em";

/** Render a labeled info row (label column + value column) inside the tracked save block */
export function infoRow(
  key: string,
  label: string,
  value: ReactElement | string | null,
  valueColor: string = core.steel,
): ReactElement | null {
  if (value == null || value === "") return null;
  return (
    <div key={key} style={{ display: "flex", alignItems: "flex-start", fontSize: "11px", marginTop: "2px" }}>
      <span style={{ color: core.hint, width: LABEL_WIDTH, flexShrink: 0, whiteSpace: "nowrap", paddingRight: "8px" }}>
        {label}
      </span>
      <div style={{ color: valueColor, flex: 1, minWidth: 0 }}>{value}</div>
    </div>
  );
}

/**
 * Compose the "Last synced" info-row value: "<time> · <attribution> ✓ · <stale hint>".
 *
 * The time binds to the last SUCCESS (`f.last_sync_at`), never the attempt time,
 * and the ✓ renders only for an at-rest file — a failed post-exit sync shows its
 * old success time with no ✓ (#1334). Appends the server-attribution segment and,
 * when the server has moved past us, the "newer version" hint.
 */
function buildLastSyncedValue(f: SaveFileStatus, isSynced: boolean, thisDeviceId: string | null): string {
  const lastSyncer = pickLastSyncer(f.device_syncs);
  const pieces: string[] = [f.last_sync_at ? formatRelativeTime(f.last_sync_at) || "Never" : "Never"];
  const attrSegment = formatAttributionSegment(f.uploaded_by_us, lastSyncer, thisDeviceId, isSynced);
  if (attrSegment !== null) pieces.push(attrSegment);
  if (f.is_current === false) {
    pieces.push("Newer version available on server");
  }
  return pieces.join(" · ");
}

/** *thisDeviceId* is `SaveStatus.device_id`: the sync records made under it read "This PC". */
export function renderSaveFileRow(
  f: SaveFileStatus,
  conflict: SyncConflict | undefined,
  lastSyncCheckAt: string | null,
  thisDeviceId: string | null = null,
): ReactElement {
  const { color, label } = statusLabel(f.status, f.last_sync_at);
  // "synced"/"skip" are the at-rest states; anything else (upload/download/
  // conflict/unknown) has work pending, so the row must not claim a successful
  // sync — no ✓, and the "Checked" hint surfaces the attempt time instead (#1334).
  const isSynced = f.status === "synced" || f.status === "skip";
  const conflictActive = f.status === "conflict" || !!conflict;
  // The slot's most recent sync ATTEMPT — surfaced as a separate "Checked" hint
  // only when this file isn't at rest, so a pending/failed file shows both the
  // last success and the recent check without duplicating the synced ✓ line.
  const checkedHint = !isSynced && lastSyncCheckAt ? formatRelativeTime(lastSyncCheckAt) : null;

  // Header value pieces (right-aligned meta: size + status)
  const headerMeta: (ReactElement | null)[] = [];
  if (f.local_size != null) {
    headerMeta.push(
      <span key="size" style={{ fontSize: "11px", color: core.hint }}>
        {formatBytes(f.local_size)}
      </span>,
    );
  }
  headerMeta.push(
    <span key="status" className="romm-save-status-label" style={{ color, fontSize: "11px", fontWeight: 600 }}>
      {label}
    </span>,
  );

  // Last synced value: "just now · <attribution> ✓" — see buildLastSyncedValue
  const lastSyncedValue = buildLastSyncedValue(f, isSynced, thisDeviceId);

  // Server save value — two lines: "RetroArch (mGBA)" / "<server_file_name>"
  const serverValueLines: ReactElement[] = [];
  if (f.server_save_id != null) {
    const emulator = emulatorDisplayName(f.server_emulator);
    if (emulator) {
      serverValueLines.push(
        <div key="srv-head" style={{ color: core.steel }}>
          {emulator}
        </div>,
      );
    }
    if (f.server_file_name) {
      serverValueLines.push(
        <div
          key="srv-fn"
          style={{ color: core.hint, fontFamily: "monospace", wordBreak: "break-all" as const, marginTop: "1px" }}
        >
          {f.server_file_name}
        </div>,
      );
    }
  }

  return (
    <DialogButton
      key={f.filename}
      style={{
        background: "transparent",
        border: "none",
        padding: "8px 0",
        textAlign: "left" as const,
        width: "100%",
        cursor: "default",
        display: "block",
      }}
      noFocusRing={false}
      onFocus={scrollFocusedToCenter}
    >
      {/* Header row: filename (left) + size + status badge (right) */}
      <div
        data-save-id={f.server_save_id ?? undefined}
        data-local-path={f.local_path ?? undefined}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          marginBottom: "4px",
        }}
      >
        <div
          style={{
            fontSize: "13px",
            color: core.text,
            fontWeight: 600,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap" as const,
            flex: 1,
            minWidth: 0,
          }}
        >
          {f.filename}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>{headerMeta}</div>
      </div>

      {/* Conflict banner (prominent) */}
      {conflictActive ? (
        <div
          style={{ fontSize: "11px", color: core.crimsonText, fontWeight: 600, marginTop: "2px", marginBottom: "2px" }}
        >
          Conflict detected — resolve from the sync action
        </div>
      ) : null}

      {/* Info rows */}
      {infoRow("last-synced", "Last synced:", lastSyncedValue)}
      {checkedHint ? infoRow("checked", "Checked:", checkedHint, core.hint) : null}
      {infoRow(
        "last-updated",
        "Last updated:",
        f.server_updated_at ? formatTimestamp(f.server_updated_at) : null,
        core.hint,
      )}
      {serverValueLines.length > 0 ? infoRow("server", "Server save:", <div>{serverValueLines}</div>) : null}
    </DialogButton>
  );
}
