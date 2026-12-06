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
    expect(screen.getByText("Guides")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Soulcalibur III (PlayStation 2) guides"));
    expect(Navigation.NavigateToExternalWeb).toHaveBeenCalledWith(
      "https://gamefaqs.gamespot.com/search?game=Soulcalibur%20III",
    );
    expect(backend.getAchievementGameLinks).not.toHaveBeenCalled();
  });

  it("adds the RetroAchievements game page for a game RetroAchievements knows", async () => {
    render(<CommunityPane romId={5} raId={77} name="Sonic" platformName="Genesis" />);
    fireEvent.click(await screen.findByText("Game page"));
    expect(Navigation.NavigateToExternalWeb).toHaveBeenCalledWith("https://retroachievements.org/game/77");
    expect(backend.getAchievementGameLinks).toHaveBeenCalledWith(5);
  });

  it("shows the guides alone, with no note about what ROM pages lack", () => {
    const { container } = render(<CommunityPane romId={5} raId={null} name="Sonic" platformName="Genesis" />);
    expect(container.querySelectorAll(".romm-core-section")).toHaveLength(1);
    expect(container.textContent).not.toMatch(/Workshop|not on ROM pages|yet\./);
  });
});
