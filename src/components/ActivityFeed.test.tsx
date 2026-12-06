import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ActivityFeed, saveSyncFeedText } from "./ActivityFeed";
import type { SaveStatus } from "../types";

const status = (over: Partial<SaveStatus> = {}): SaveStatus =>
  ({ rom_id: 1, files: [], playtime: {}, device_id: "d", last_sync_check_at: null, ...over }) as SaveStatus;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ActivityFeed", () => {
  it("draws Steam's two sections: the post-game summary, then the feed of unlocks and save sync", () => {
    vi.stubGlobal("appStore", {
      GetAppOverviewByAppID: () => ({
        rt_last_time_played: Math.floor(Date.now() / 1000),
        minutes_playtime_forever: 90,
      }),
    });
    const onViewAll = vi.fn();
    const { container } = render(
      <ActivityFeed
        appId={7}
        saveSyncEnabled={true}
        saveStatus={status({ save_sync_display: { status: "synced", label: "Synced", last_sync_check_at: null } })}
        digest={{
          earned: 1,
          total: 4,
          latest: [{ id: 3, title: "Ring Master", date: "2025-02-14 15:45:38", hardcore: true }],
        }}
        onViewAll={onViewAll}
      />,
    );
    const headings = Array.from(container.querySelectorAll(".romm-core-heading")).map((h) => h.textContent);
    expect(headings).toEqual(["Post-Game Summary", "Activity"]);
    expect(container.textContent).toContain("Today");
    expect(container.textContent).toContain("You've played for 1h 30m");
    expect(container.textContent).toContain("You've unlocked 1/4 (25%)");
    expect(container.textContent).toContain("Unlocked Ring Master (hardcore)");
    expect(container.textContent).toContain("Cloud saves");
    expect(container.textContent).toContain("Up to date");
    expect(container.textContent).not.toContain("RomM");
    fireEvent.click(screen.getByText("View all achievements"));
    expect(onViewAll).toHaveBeenCalled();
  });

  it("leaves out the post-game summary for a game never played, and says the feed is empty", () => {
    vi.stubGlobal("appStore", { GetAppOverviewByAppID: () => ({}) });
    const { container } = render(
      <ActivityFeed appId={7} saveSyncEnabled={false} saveStatus={null} digest={null} onViewAll={vi.fn()} />,
    );
    expect(container.textContent).not.toContain("Post-Game Summary");
    expect(container.textContent).toContain("Nothing yet");
  });

  it("words the cloud saves line as Your stuff's row does, naming no server", () => {
    expect(saveSyncFeedText(false, status())).toBeNull();
    expect(saveSyncFeedText(true, null)).toBeNull();
    const at = new Date(Date.now() - 5 * 60000).toISOString();
    expect(
      saveSyncFeedText(true, status({ save_sync_display: { status: "synced", label: null, last_sync_check_at: at } })),
    ).toBe("Synced 5 minutes ago · Up to date");
    expect(
      saveSyncFeedText(
        true,
        status({ save_sync_display: { status: "none", label: "Server unreachable", last_sync_check_at: null } }),
      ),
    ).toBe("Cloud unreachable");
  });
});
