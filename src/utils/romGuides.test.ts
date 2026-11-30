import { afterEach, describe, expect, it, vi } from "vitest";
import { Navigation } from "@decky/ui";
import { gameFaqsUrl, isGuideUrl, openGuide, openWalkthrough, walkthroughUrl } from "./romGuides";

const CORE = Symbol.for("core.gameView");
const host = globalThis as unknown as Record<symbol, unknown>;

afterEach(() => {
  delete host[CORE];
  vi.clearAllMocks();
});

describe("guide URLs", () => {
  it("search GameFAQs for the title and YouTube for title, platform and 'walkthrough'", () => {
    expect(gameFaqsUrl("Soulcalibur III")).toBe("https://gamefaqs.gamespot.com/search?game=Soulcalibur%20III");
    expect(walkthroughUrl("Soulcalibur III", "PlayStation 2")).toBe(
      "https://www.youtube.com/results?search_query=Soulcalibur%20III%20PlayStation%202%20walkthrough",
    );
    expect(gameFaqsUrl("  ")).toBeUndefined();
    expect(walkthroughUrl("")).toBeUndefined();
  });

  it("opens only https guide hosts without user info or port", () => {
    expect(isGuideUrl("https://gamefaqs.gamespot.com/search?game=x")).toBe(true);
    expect(isGuideUrl("http://gamefaqs.gamespot.com/")).toBe(false);
    expect(isGuideUrl("https://user@www.youtube.com/")).toBe(false);
    expect(isGuideUrl("https://evil.example/")).toBe(false);
    expect(openGuide("https://evil.example/")).toBe(false);
    expect(Navigation.NavigateToExternalWeb).not.toHaveBeenCalled();
    expect(openGuide(gameFaqsUrl("Sonic"))).toBe(true);
    expect(Navigation.NavigateToExternalWeb).toHaveBeenCalledWith("https://gamefaqs.gamespot.com/search?game=Sonic");
  });

  it("opens the walkthrough through Core when Core publishes openWalkthrough, else itself", () => {
    const viaCore = vi.fn(() => true);
    host[CORE] = { version: 1, openWalkthrough: viaCore };
    expect(openWalkthrough("Sonic", "Genesis")).toBe(true);
    expect(viaCore).toHaveBeenCalledWith("Sonic", "Genesis");
    expect(Navigation.NavigateToExternalWeb).not.toHaveBeenCalled();
    delete host[CORE];
    expect(openWalkthrough("Sonic", "Genesis")).toBe(true);
    expect(Navigation.NavigateToExternalWeb).toHaveBeenCalledWith(walkthroughUrl("Sonic", "Genesis"));
  });
});
