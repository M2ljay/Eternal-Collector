import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Navigation } from "@decky/ui";
import * as backend from "../api/backend";
import { createElement } from "react";
import { CommunityPane } from "./CommunityPane";
import { WALKTHROUGH_OPENED_KEY } from "../utils/romGuides";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(backend.getAchievementGameLinks).mockResolvedValue({
    success: true,
    game_url: "https://retroachievements.org/game/77",
    guide_url: null,
    web_api_configured: false,
  });
});

vi.mock("../api/backend", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/backend")>()),
  logError: vi.fn(),
}));

const CORE = Symbol.for("core.gameView");
const host = globalThis as unknown as Record<symbol, unknown>;

afterEach(() => {
  delete host[CORE];
  localStorage.clear();
});

describe("CommunityPane (Walkthrough & Guides, Core 3.4.24 P0 #6)", () => {
  it("draws Core's pane layout without Core: the walkthrough strip, then hairline guide rows; no cards", () => {
    const { container } = render(
      <CommunityPane appId={9} romId={5} raId={null} name="Soulcalibur III" platformName="PlayStation 2" />,
    );
    expect(container.querySelector(".romm-community-card")).toBeNull();
    expect(container.querySelector(".romm-core-heading")).toBeNull();
    const strip = container.querySelector(".romm-walkthrough-strip")!;
    expect(strip.querySelector(".romm-walkthrough-kicker")?.textContent).toBe("Walkthrough");
    expect(strip.querySelector(".romm-walkthrough-name")?.textContent).toBe("Soulcalibur III");
    expect(strip.querySelector(".romm-walkthrough-note")?.textContent).toBe("Video · YouTube");
    const rows = Array.from(container.querySelectorAll(".romm-guide-row"));
    expect(
      rows.map((r) => [
        r.querySelector(".romm-guide-title")?.textContent,
        r.querySelector(".romm-guide-source")?.textContent,
      ]),
    ).toEqual([
      ["Full walkthrough", "Video · YouTube"],
      ["Walkthroughs, FAQs & maps", "GameFAQs"],
      ["Boss guide", "Video · YouTube"],
    ]);
    expect(backend.getAchievementGameLinks).not.toHaveBeenCalled();
  });

  it("opens each guide in Steam's browser, for the game and console", () => {
    render(<CommunityPane appId={9} romId={5} raId={null} name="Soulcalibur III" platformName="PlayStation 2" />);
    fireEvent.click(screen.getByText("Walkthroughs, FAQs & maps"));
    expect(Navigation.NavigateToExternalWeb).toHaveBeenLastCalledWith(
      "https://gamefaqs.gamespot.com/search?game=Soulcalibur%20III",
    );
    fireEvent.click(screen.getByText("Boss guide"));
    expect(Navigation.NavigateToExternalWeb).toHaveBeenLastCalledWith(
      "https://www.youtube.com/results?search_query=Soulcalibur%20III%20PlayStation%202%20all%20bosses%20guide",
    );
    fireEvent.click(screen.getByText("Start Walkthrough"));
    expect(Navigation.NavigateToExternalWeb).toHaveBeenLastCalledWith(
      "https://www.youtube.com/results?search_query=Soulcalibur%20III%20PlayStation%202%20walkthrough",
    );
  });

  it("remembers the walkthrough: Continue / Resume with the day it was last opened", () => {
    render(<CommunityPane appId={9} romId={5} raId={null} name="Sonic" platformName="Genesis" />);
    fireEvent.click(screen.getByText("Start Walkthrough"));
    expect(Number(localStorage.getItem(`${WALKTHROUGH_OPENED_KEY}5`))).toBeGreaterThan(0);
    expect(screen.getByText("Continue Walkthrough")).toBeInTheDocument();
    expect(screen.getByText("Last opened today")).toBeInTheDocument();
    expect(screen.getByText("Resume Walkthrough")).toBeInTheDocument();
  });

  it("adds the RetroAchievements game page as the achievement guide, and the Trophies & Bosses filter", async () => {
    const { container } = render(<CommunityPane appId={9} romId={5} raId={77} name="Sonic" platformName="Genesis" />);
    fireEvent.click(await screen.findByText("Achievement guide"));
    expect(Navigation.NavigateToExternalWeb).toHaveBeenCalledWith("https://retroachievements.org/game/77");
    expect(backend.getAchievementGameLinks).toHaveBeenCalledWith(5);
    const pills = Array.from(container.querySelectorAll(".romm-guide-pill"));
    expect(pills.map((p) => p.textContent)).toEqual(["All", "Walkthroughs", "Trophies & Bosses"]);
    expect(pills[0]!.getAttribute("data-pressed")).toBe("true");
    fireEvent.click(pills[2]!);
    expect(Array.from(container.querySelectorAll(".romm-guide-title")).map((t) => t.textContent)).toEqual([
      "Achievement guide",
      "Boss guide",
    ]);
  });

  it("keeps Enhancements as the last row when something can open the game's mods, and leaves it out otherwise", () => {
    const onOpenEnhancements = vi.fn();
    const { container, unmount } = render(
      <CommunityPane
        appId={9}
        romId={5}
        raId={null}
        name="Sonic"
        platformName="Genesis"
        onOpenEnhancements={onOpenEnhancements}
      />,
    );
    const titles = Array.from(container.querySelectorAll(".romm-guide-title")).map((t) => t.textContent);
    expect(titles[titles.length - 1]).toBe("Enhancements");
    fireEvent.click(screen.getByText("Enhancements"));
    expect(onOpenEnhancements).toHaveBeenCalled();
    unmount();
    render(
      <CommunityPane appId={9} romId={5} raId={null} name="Sonic" platformName="Genesis" onOpenEnhancements={null} />,
    );
    expect(screen.queryByText("Enhancements")).toBeNull();
  });

  it("draws Core's WalkthroughGuides when Core publishes it, with the ROM's app id, name and console", () => {
    const seen: unknown[] = [];
    host[CORE] = {
      version: 2,
      WalkthroughGuides: (props: unknown) => {
        seen.push(props);
        return createElement("div", { className: "core-community-guides" }, "core pane");
      },
    };
    const { container } = render(
      <CommunityPane
        appId={9}
        romId={5}
        raId={null}
        name="Sonic"
        platformName="Genesis"
        onOpenEnhancements={() => {}}
      />,
    );
    expect(container.querySelector(".core-community-guides")).not.toBeNull();
    expect(container.querySelector(".romm-walkthrough-strip")).toBeNull();
    expect(seen[0]).toEqual({ appId: 9, name: "Sonic", platform: "Genesis", rom: true });
    expect(screen.getByText("Enhancements")).toBeInTheDocument();
  });

  it("falls back to its own pane, and logs, when Core's pane throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    host[CORE] = {
      version: 2,
      WalkthroughGuides: () => {
        throw new Error("boom");
      },
    };
    const { container } = render(<CommunityPane appId={9} romId={5} raId={null} name="Sonic" platformName="Genesis" />);
    expect(container.querySelector(".romm-walkthrough-strip")).not.toBeNull();
    expect(backend.logError).toHaveBeenCalled();
  });

  it("says there are no guides without the game's name, and asks Core for nothing then", () => {
    const Guides = vi.fn(() => null);
    host[CORE] = { version: 2, WalkthroughGuides: Guides };
    render(<CommunityPane appId={9} romId={5} raId={null} name="" platformName="Genesis" />);
    expect(screen.getByText("No guides without the game's name.")).toBeInTheDocument();
    expect(Guides).not.toHaveBeenCalled();
  });
});
