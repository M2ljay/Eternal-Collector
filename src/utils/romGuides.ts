/**
 * The Community tab's guides for a ROM: a GameFAQs search and a YouTube
 * walkthrough search, opened in Steam's own browser.
 *
 * Only the game's title (and, for the walkthrough, its platform name) goes into
 * a URL — never anything about the user or the RomM server. A URL is opened only
 * when it is https on one of the two hosts below.
 */

import { Navigation } from "@decky/ui";
import { coreGameView } from "./coreGameView";

const GUIDE_HOSTS = new Set(["gamefaqs.gamespot.com", "www.youtube.com"]);

function clean(value: string | null | undefined): string {
  return [...(value ?? "")]
    .map((ch) => (ch.charCodeAt(0) < 0x20 ? " " : ch))
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

/** GameFAQs' search for the game's title; undefined without a title. */
export function gameFaqsUrl(title: string): string | undefined {
  const name = clean(title);
  if (!name) return undefined;
  return `https://gamefaqs.gamespot.com/search?game=${encodeURIComponent(name)}`;
}

/** A YouTube search for "<title> <platform> walkthrough" — the same URL Core's `openWalkthrough` builds. */
export function walkthroughUrl(title: string, platform?: string | null): string | undefined {
  const name = clean(title);
  if (!name) return undefined;
  const words = [name, clean(platform), "walkthrough"].filter(Boolean).join(" ");
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(words)}`;
}

/** Whether *url* is one of the guide searches above (https, a guide host, no user info or port). */
export function isGuideUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === "https:" &&
    !parsed.username &&
    !parsed.password &&
    !parsed.port &&
    GUIDE_HOSTS.has(parsed.hostname.toLowerCase())
  );
}

/** Open a guide search in Steam's browser; anything but a guide URL is refused. Returns whether it opened. */
export function openGuide(url: string | undefined): boolean {
  if (!url || !isGuideUrl(url)) return false;
  Navigation.NavigateToExternalWeb(url);
  return true;
}

/**
 * The walkthrough search: through Core's `openWalkthrough` when Core publishes it
 * (Steam's browser, the overlay's in a game), else opened here.
 */
export function openWalkthrough(title: string, platform?: string | null): boolean {
  const viaCore = coreGameView()?.openWalkthrough;
  if (viaCore) {
    try {
      if (viaCore(title, platform ?? undefined)) return true;
    } catch {
      // Core's call failed: the page opens it itself.
    }
  }
  return openGuide(walkthroughUrl(title, platform));
}
