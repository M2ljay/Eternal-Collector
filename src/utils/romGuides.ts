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

/** A YouTube search for "<title> <platform> <words>": a guide video for the game on its console. */
export function youtubeGuideUrl(title: string, platform: string | null | undefined, words: string): string | undefined {
  const name = clean(title);
  if (!name) return undefined;
  const query = [name, clean(platform), clean(words)].filter(Boolean).join(" ");
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

/**
 * The Walkthrough & Guides pane's rows for a ROM (Core 3.4.24 P0 #6), in the layout of Core's pane on Steam's Community
 * tab: Core's filters (All, Walkthroughs, Trophies & Bosses; Checklists has nothing to offer a ROM, so it is not shown)
 * and its row kinds, from what can be opened for a ROM. Nothing is fetched: each row is a search for the game's title
 * and console, or the RetroAchievements game page the backend already answered.
 */
export type RomGuideFilter = "all" | "walkthroughs" | "trophies";
export const ROM_GUIDE_FILTERS: readonly RomGuideFilter[] = ["all", "walkthroughs", "trophies"];
export interface RomGuideRow {
  id: "walkthrough" | "faqs" | "achievements" | "bosses";
  filter: Exclude<RomGuideFilter, "all">;
  title: string;
  source: string;
  kind: "guide" | "retroachievements";
  url: string;
}

export function romGuideRows(
  title: string,
  platform: string | null | undefined,
  raGameUrl: string | null,
): RomGuideRow[] {
  const rows: RomGuideRow[] = [];
  const push = (row: Omit<RomGuideRow, "url">, url: string | undefined | null) => {
    if (url) rows.push({ ...row, url });
  };
  const video = "Video · YouTube";
  push(
    { id: "walkthrough", filter: "walkthroughs", title: "Full walkthrough", source: video, kind: "guide" },
    walkthroughUrl(title, platform),
  );
  push(
    { id: "faqs", filter: "walkthroughs", title: "Walkthroughs, FAQs & maps", source: "GameFAQs", kind: "guide" },
    gameFaqsUrl(title),
  );
  push(
    {
      id: "achievements",
      filter: "trophies",
      title: "Achievement guide",
      source: "RetroAchievements",
      kind: "retroachievements",
    },
    clean(title) ? raGameUrl : null,
  );
  push(
    { id: "bosses", filter: "trophies", title: "Boss guide", source: video, kind: "guide" },
    youtubeGuideUrl(title, platform, "all bosses guide"),
  );
  return rows;
}

/** The filter pills shown: All, then only the filters that have a row; none at all for fewer than two kinds. */
export function shownRomGuideFilters(rows: readonly RomGuideRow[]): RomGuideFilter[] {
  const shown = ROM_GUIDE_FILTERS.filter((f) => f === "all" || rows.some((row) => row.filter === f));
  return shown.length > 2 ? shown : [];
}

/** The walkthrough strip's state, as Core's: never opened is "start", else "continue" with the days since. */
export function walkthroughStripState(
  lastOpened: unknown,
  now: number,
): { state: "start" } | { state: "continue"; days: number } {
  const at = Number(lastOpened);
  if (!Number.isFinite(at) || at <= 0 || at > now + 60_000) return { state: "start" };
  return { state: "continue", days: Math.max(0, Math.floor((now - at) / 86_400_000)) };
}

/** Where the page remembers when a ROM's walkthrough was last opened (only the time; nothing about the user). */
export const WALKTHROUGH_OPENED_KEY = "romm.walkthrough.opened.";

export function readWalkthroughOpened(romId: number): number {
  try {
    return Number(localStorage.getItem(`${WALKTHROUGH_OPENED_KEY}${romId}`)) || 0;
  } catch {
    return 0;
  }
}

export function markWalkthroughOpened(romId: number, now: number = Date.now()): number {
  try {
    localStorage.setItem(`${WALKTHROUGH_OPENED_KEY}${romId}`, String(now));
  } catch {
    // Not remembered: the strip says Start next time.
  }
  return now;
}
