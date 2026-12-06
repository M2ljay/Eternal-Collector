import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Navigation } from "@decky/ui";
import * as backend from "../api/backend";
import { CommunityPane } from "./CommunityPane";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(backend.getAchievementGameLinks).mockResolvedValue({
    success: true,
    game_url: "https://retroachievements.org/game/77",
    guide_url: null,
    web_api_configured: false,
  });
});

describe("CommunityPane", () => {
  it("offers the GameFAQs and walkthrough guides for the game and console", () => {
    render(<CommunityPane romId={5} raId={null} name="Soulcalibur III" platformName="PlayStation 2" />);
    expect(screen.getByText("Guides & Enhancements")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Walkthrough & Guides"));
    expect(Navigation.NavigateToExternalWeb).toHaveBeenCalledWith(
      "https://gamefaqs.gamespot.com/search?game=Soulcalibur%20III",
    );
    fireEvent.click(screen.getByText("Video Walkthrough"));
    expect(Navigation.NavigateToExternalWeb).toHaveBeenLastCalledWith(
      "https://www.youtube.com/results?search_query=Soulcalibur%20III%20PlayStation%202%20walkthrough",
    );
    expect(backend.getAchievementGameLinks).not.toHaveBeenCalled();
  });

  it("adds the Achievements Hub (the RetroAchievements game page) for a game RetroAchievements knows", async () => {
    render(<CommunityPane romId={5} raId={77} name="Sonic" platformName="Genesis" />);
    fireEvent.click(await screen.findByText("Achievements Hub"));
    expect(Navigation.NavigateToExternalWeb).toHaveBeenCalledWith("https://retroachievements.org/game/77");
    expect(backend.getAchievementGameLinks).toHaveBeenCalledWith(5);
  });

  it("draws four cards, each with gradient art, a kicker, a title and a note", async () => {
    const onOpenEnhancements = vi.fn();
    const { container } = render(
      <CommunityPane romId={5} raId={77} name="Sonic" platformName="Genesis" onOpenEnhancements={onOpenEnhancements} />,
    );
    await screen.findByText("Achievements Hub");
    const cards = Array.from(container.querySelectorAll(".romm-community-card"));
    expect(cards.map((c) => c.querySelector(".romm-community-title")?.textContent)).toEqual([
      "Walkthrough & Guides",
      "Video Walkthrough",
      "Achievements Hub",
      "Enhancements",
    ]);
    for (const card of cards) {
      expect((card.querySelector(".romm-community-art") as HTMLElement).style.background).toContain("linear-gradient");
      expect(card.querySelector(".romm-community-kicker")?.textContent).not.toBe("");
      expect(card.querySelector(".romm-community-note")?.textContent).not.toBe("");
    }
    fireEvent.click(screen.getByText("Enhancements"));
    expect(onOpenEnhancements).toHaveBeenCalled();
  });

  it("leaves Enhancements out when nothing can open the game's mods", () => {
    render(<CommunityPane romId={5} raId={null} name="Sonic" platformName="Genesis" onOpenEnhancements={null} />);
    expect(screen.queryByText("Enhancements")).toBeNull();
  });

  it("shows the cards alone, with no note about what ROM pages lack", () => {
    const { container } = render(<CommunityPane romId={5} raId={null} name="Sonic" platformName="Genesis" />);
    expect(container.querySelectorAll(".romm-core-section")).toHaveLength(1);
    expect(container.textContent).not.toMatch(/Workshop|not on ROM pages|yet\./);
  });
});
