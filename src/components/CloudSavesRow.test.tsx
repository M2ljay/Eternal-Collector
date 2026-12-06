import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { CloudSavesRow, cloudSavesColor, cloudSavesLine, cloudSavesSummary } from "./CloudSavesRow";
import type { SaveStatus, SaveSyncDisplay } from "../types";
import { core } from "../theme/coreTokens";

const status = (display?: SaveSyncDisplay, over: Partial<SaveStatus> = {}): SaveStatus =>
  ({
    rom_id: 1,
    files: [],
    playtime: {},
    device_id: "d",
    last_sync_check_at: null,
    ...(display ? { save_sync_display: display } : {}),
    ...over,
  }) as SaveStatus;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-06T15:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("cloudSavesSummary", () => {
  const hourAgo = "2026-12-06T14:00:00Z";

  it("reads a recent sync as Steam's cloud status does", () => {
    const summary = cloudSavesSummary(status({ status: "synced", label: null, last_sync_check_at: hourAgo }), 0);
    expect(summary).toEqual({ when: "Synced 1 hour ago", state: "Up to date", tone: "done" });
    expect(cloudSavesLine(summary)).toBe("Synced 1 hour ago · Up to date");
  });

  it("puts a conflict first, whatever the display says", () => {
    expect(cloudSavesSummary(status({ status: "synced", label: null, last_sync_check_at: hourAgo }), 2)).toMatchObject({
      state: "Conflict",
      tone: "problem",
    });
    expect(
      cloudSavesSummary(status({ status: "conflict", label: "Conflict", last_sync_check_at: null }), 0).state,
    ).toBe("Conflict");
  });

  it("words the backend's pending and empty states without naming a server", () => {
    const say = (display: SaveSyncDisplay) => cloudSavesSummary(status(display), 0).state;
    expect(say({ status: "pending", label: "Local changes", last_sync_check_at: null })).toBe("Waiting to upload");
    expect(say({ status: "pending", label: "Server newer", last_sync_check_at: null })).toBe("Newer save in the cloud");
    expect(say({ status: "synced", label: "Not synced", last_sync_check_at: null })).toBe("Not synced yet");
    expect(say({ status: "none", label: "Server unreachable", last_sync_check_at: null })).toBe("Cloud unreachable");
    expect(say({ status: "none", label: "No saves", last_sync_check_at: null })).toBe("No saves yet");
    expect(cloudSavesSummary(null, 0)).toEqual({ when: null, state: "Not checked yet", tone: "quiet" });
  });

  it("says just now for the play bar's own sync", () => {
    expect(cloudSavesSummary(status({ status: "synced", label: "Just now", last_sync_check_at: null }), 0).when).toBe(
      "Synced just now",
    );
  });

  it("colours done green, waiting amber, a problem crimson", () => {
    expect(cloudSavesColor("done")).toBe(core.success);
    expect(cloudSavesColor("pending")).toBe(core.warning);
    expect(cloudSavesColor("problem")).toBe(core.crimsonText);
    expect(cloudSavesColor("quiet")).toBe(core.hint);
  });
});

describe("CloudSavesRow", () => {
  it("draws one row, Automatic cloud sync · when · state, and opens the details", () => {
    const onOpenDetails = vi.fn();
    const { container } = render(
      <CloudSavesRow
        saveStatus={status({ status: "synced", label: null, last_sync_check_at: "2026-12-06T14:00:00Z" })}
        conflictCount={0}
        onOpenDetails={onOpenDetails}
      />,
    );
    const row = container.querySelector(".romm-cloud-row") as HTMLElement;
    expect(row.textContent).toBe("Automatic cloud syncSynced 1 hour agoUp to dateDetails");
    expect(row.textContent).not.toMatch(/RomM|\.zip|C:\\|#\d/);
    fireEvent.click(row);
    expect(onOpenDetails).toHaveBeenCalled();
  });
});
