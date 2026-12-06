import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render } from "@testing-library/react";
import { renderSaveFileRow, infoRow } from "./SaveFileRow";
import type { SaveFileStatus, SyncConflict } from "../../types";

function makeFile(overrides: Partial<SaveFileStatus> = {}): SaveFileStatus {
  return {
    filename: "save.srm",
    local_path: null,
    local_hash: null,
    local_mtime: null,
    local_size: null,
    server_save_id: null,
    server_file_name: null,
    server_emulator: null,
    server_updated_at: null,
    server_size: null,
    last_sync_at: null,
    status: "synced",
    ...overrides,
  };
}

function makeConflict(overrides: Partial<SyncConflict> = {}): SyncConflict {
  return {
    type: "sync_conflict",
    rom_id: 1,
    filename: "save.srm",
    server_save_id: 1,
    server_updated_at: "2025-06-15T10:00:00Z",
    server_size: 100,
    local_path: null,
    local_hash: null,
    local_mtime: null,
    local_size: null,
    created_at: "2025-06-15T10:00:00Z",
    ...overrides,
  };
}

describe("infoRow", () => {
  it("returns null when value is null", () => {
    expect(infoRow("k", "Label:", null)).toBeNull();
  });

  it("returns null when value is an empty string", () => {
    expect(infoRow("k", "Label:", "")).toBeNull();
  });

  it("renders a row when value is a non-empty string", () => {
    const el = infoRow("k", "Last:", "hello");
    expect(el).not.toBeNull();
    const { container } = render(<div>{el}</div>);
    expect(container.textContent).toContain("Last:");
    expect(container.textContent).toContain("hello");
  });

  it("keeps the label on one line in a column that grows with the text size", () => {
    const { container } = render(<div>{infoRow("k", "Last synced:", "25 Nov")}</div>);
    const label = container.querySelector("span") as HTMLElement;
    expect(label.textContent).toBe("Last synced:");
    expect(label.style.width).toBe("8.5em");
    expect(label.style.whiteSpace).toBe("nowrap");
  });
});

describe("renderSaveFileRow", () => {
  // Pin time for deterministic relative formatting
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-06-15T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("renders filename", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile(), undefined, null)}</div>);
    expect(container.textContent).toContain("save.srm");
  });

  it("renders 'Synced' status badge for status 'synced'", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ status: "synced" }), undefined, null)}</div>);
    expect(container.querySelector(".romm-save-status-label")?.textContent).toBe("Synced");
  });

  it("renders 'Local changes' badge for status 'upload'", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ status: "upload" }), undefined, null)}</div>);
    expect(container.querySelector(".romm-save-status-label")?.textContent).toBe("Local changes");
  });

  it("renders 'Server newer' badge for status 'download'", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ status: "download" }), undefined, null)}</div>);
    expect(container.querySelector(".romm-save-status-label")?.textContent).toBe("Server newer");
  });

  it("renders 'Conflict' badge for status 'conflict'", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ status: "conflict" }), undefined, null)}</div>);
    expect(container.querySelector(".romm-save-status-label")?.textContent).toBe("Conflict");
  });

  it("renders 'Status unknown' badge for status 'unknown'", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ status: "unknown" }), undefined, null)}</div>);
    expect(container.querySelector(".romm-save-status-label")?.textContent).toBe("Status unknown");
  });

  it("renders 'Not synced' badge when status is unrecognized and last_sync_at is null", () => {
    const { container } = render(
      <div>
        {renderSaveFileRow(makeFile({ status: "weird" as unknown as SaveFileStatus["status"] }), undefined, null)}
      </div>,
    );
    expect(container.querySelector(".romm-save-status-label")?.textContent).toBe("Not synced");
  });

  it("shows size in the header when local_size is set", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ local_size: 2048 }), undefined, null)}</div>);
    expect(container.textContent).toContain("2.0 KB");
  });

  it("omits size when local_size is null", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ local_size: null }), undefined, null)}</div>);
    expect(container.textContent).not.toContain("KB");
    expect(container.textContent).not.toContain(" B");
  });

  it("shows the conflict banner when status === 'conflict'", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ status: "conflict" }), undefined, null)}</div>);
    expect(container.textContent).toContain("Conflict detected — resolve from the sync action");
  });

  it("shows the conflict banner when a conflict arg is passed (even with non-conflict status)", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ status: "synced" }), makeConflict(), null)}</div>);
    expect(container.textContent).toContain("Conflict detected — resolve from the sync action");
  });

  it("hides the conflict banner when no conflict and status is not 'conflict'", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ status: "synced" }), undefined, null)}</div>);
    expect(container.textContent).not.toContain("Conflict detected — resolve from the sync action");
  });

  it("renders the last-synced info row with 'Never' when neither check nor file timestamp is set", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ last_sync_at: null }), undefined, null)}</div>);
    expect(container.textContent).toContain("Last synced:");
    expect(container.textContent).toContain("Never");
  });

  it("binds 'Last synced' to the success time (last_sync_at), not the attempt time (#1334)", () => {
    // last_sync_at is 30m ago; the sync CHECK ran 5m ago. "Last synced" must
    // show the success time, so a later attempt never inflates the displayed
    // sync recency.
    const { container } = render(
      <div>
        {renderSaveFileRow(
          makeFile({ status: "synced", last_sync_at: "2025-06-15T11:30:00Z" }),
          undefined,
          "2025-06-15T11:55:00Z",
        )}
      </div>,
    );
    expect(container.textContent).toContain("Last synced:");
    expect(container.textContent).toContain("30m ago");
  });

  it("shows 'Never' with no ✓ for an un-synced file, and surfaces the attempt as 'Checked' (#1334)", () => {
    // A pending upload with no prior successful sync: no green ✓, "Last synced:
    // Never", and the recent check shown separately as a "Checked" hint.
    const { container } = render(
      <div>
        {renderSaveFileRow(makeFile({ status: "upload", last_sync_at: null }), undefined, "2025-06-15T11:30:00Z")}
      </div>,
    );
    expect(container.textContent).toContain("Last synced:");
    expect(container.textContent).toContain("Never");
    expect(container.textContent).not.toContain("✓");
    expect(container.textContent).toContain("Checked:");
    expect(container.textContent).toContain("30m ago");
  });

  it("omits the 'Checked' hint for a synced file — the ✓ line already conveys currency", () => {
    const { container } = render(
      <div>
        {renderSaveFileRow(
          makeFile({ status: "synced", last_sync_at: "2025-06-15T11:30:00Z" }),
          undefined,
          "2025-06-15T11:55:00Z",
        )}
      </div>,
    );
    expect(container.textContent).not.toContain("Checked:");
  });

  it("renders the last-updated info row when server_updated_at is set", () => {
    const { container } = render(
      <div>{renderSaveFileRow(makeFile({ server_updated_at: "2025-06-15T10:00:00Z" }), undefined, null)}</div>,
    );
    expect(container.textContent).toContain("Last updated:");
  });

  it("skips the last-updated row when server_updated_at is null", () => {
    const { container } = render(
      <div>{renderSaveFileRow(makeFile({ server_updated_at: null }), undefined, null)}</div>,
    );
    expect(container.textContent).not.toContain("Last updated:");
  });

  it("renders the server save sub-block without RomM's save id", () => {
    const { container } = render(
      <div>{renderSaveFileRow(makeFile({ server_save_id: 42, server_file_name: "a.srm" }), undefined, null)}</div>,
    );
    expect(container.textContent).toContain("Server save:");
    expect(container.textContent).not.toContain("#42");
  });

  it("names the emulator by its friendly name, with no slot or id", () => {
    const { container } = render(
      <div>
        {renderSaveFileRow(makeFile({ server_save_id: 5, server_emulator: "pcsx2" }), undefined, null)}
        {renderSaveFileRow(
          makeFile({ filename: "b.srm", server_save_id: 42, server_emulator: "retroarch-mgba" }),
          undefined,
          null,
        )}
      </div>,
    );
    expect(container.textContent).toContain("PCSX2");
    expect(container.textContent).toContain("RetroArch (mGBA)");
    expect(container.textContent).not.toMatch(/#5|#42|pcsx2|retroarch-mgba/);
  });

  it("renders the server filename line when server_file_name is set", () => {
    const { container } = render(
      <div>
        {renderSaveFileRow(makeFile({ server_save_id: 42, server_file_name: "remote_save.srm" }), undefined, null)}
      </div>,
    );
    expect(container.textContent).toContain("remote_save.srm");
  });

  it("skips the server save sub-block when server_save_id is null", () => {
    const { container } = render(<div>{renderSaveFileRow(makeFile({ server_save_id: null }), undefined, null)}</div>);
    expect(container.textContent).not.toContain("Server save:");
  });

  it("never shows the local path, but keeps it and the save id on the row for diagnostics", () => {
    const path = "C:\\Emulation\\saves\\pcsx2\\SLUS-21216.pcsx2.zip";
    const { container } = render(
      <div>{renderSaveFileRow(makeFile({ local_path: path, server_save_id: 5 }), undefined, null)}</div>,
    );
    expect(container.textContent).not.toContain("Local path:");
    expect(container.textContent).not.toContain(path);
    const head = container.querySelector<HTMLElement>("[data-local-path]");
    expect(head?.dataset.localPath).toBe(path);
    expect(head?.dataset.saveId).toBe("5");
  });

  it("carries no diagnostic attributes when there is no path or server save", () => {
    const { container } = render(
      <div>{renderSaveFileRow(makeFile({ local_path: null, server_save_id: null }), undefined, null)}</div>,
    );
    expect(container.querySelector("[data-local-path]")).toBeNull();
    expect(container.querySelector("[data-save-id]")).toBeNull();
  });

  it("calls this device 'This PC', never by its registered name, when uploaded_by_us is true", () => {
    const { container } = render(
      <div>
        {renderSaveFileRow(
          makeFile({
            status: "synced",
            uploaded_by_us: true,
            device_syncs: [
              { device_id: "d1", device_name: "deck", is_current: true, last_synced_at: "2025-06-15T11:00:00Z" },
            ],
          }),
          undefined,
          "2025-06-15T11:30:00Z",
        )}
      </div>,
    );
    expect(container.textContent).toContain("This PC ✓");
    expect(container.textContent).not.toContain("deck");
  });

  it("appends 'Another device ✓' when uploaded_by_us is false", () => {
    const { container } = render(
      <div>
        {renderSaveFileRow(
          makeFile({
            status: "synced",
            uploaded_by_us: false,
            device_syncs: [
              { device_id: "d1", device_name: "deck", is_current: true, last_synced_at: "2025-06-15T11:00:00Z" },
            ],
          }),
          undefined,
          "2025-06-15T11:30:00Z",
        )}
      </div>,
    );
    expect(container.textContent).toContain("Another device ✓");
  });

  it("with no upload flag, names this device 'This PC' and keeps another device's name", () => {
    const syncs = (deviceId: string, name: string) => [
      { device_id: deviceId, device_name: name, is_current: true, last_synced_at: "2025-06-15T11:00:00Z" },
    ];
    const { container } = render(
      <div>
        {renderSaveFileRow(
          makeFile({ status: "synced", uploaded_by_us: null, device_syncs: syncs("me", "DESKTOP-IG5HJEL") }),
          undefined,
          null,
          "me",
        )}
        {renderSaveFileRow(
          makeFile({
            filename: "b.srm",
            status: "synced",
            uploaded_by_us: null,
            device_syncs: syncs("d2", "steamdeck"),
          }),
          undefined,
          null,
          "me",
        )}
      </div>,
    );
    expect(container.textContent).toContain("This PC ✓");
    expect(container.textContent).toContain("steamdeck ✓");
    expect(container.textContent).not.toContain("DESKTOP-IG5HJEL");
  });

  it("appends 'Newer version available on server' when is_current is false", () => {
    const { container } = render(
      <div>
        {renderSaveFileRow(makeFile({ status: "synced", is_current: false }), undefined, "2025-06-15T11:30:00Z")}
      </div>,
    );
    expect(container.textContent).toContain("Newer version available on server");
  });
});
