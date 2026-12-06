/**
 * A request, made from outside the ROM game page, to open one tab on one ROM's
 * page: the achievements bridge's `openRomAchievements` sets it just before it
 * navigates to `/library/app/<appId>`.
 *
 * There is one request at a time, keyed by the Steam shortcut appId, and it is
 * taken once: by the page's first load when the page is not shown yet, or at
 * once by a page for that appId that has already loaded. A request nobody takes
 * within `ROM_TAB_REQUEST_TTL_MS` is dropped, so a navigation that never reached
 * the page cannot change the tab of a later, unrelated visit.
 */

import { romTabFor } from "./coreGameView";

export const ROM_TAB_REQUEST_TTL_MS = 15_000;

/** A taken request: the tab to open, and an id telling two requests for the same tab apart. */
export interface RomTabReveal {
  readonly id: number;
  readonly tab: string;
}

interface PendingTabRequest {
  readonly id: number;
  readonly appId: number;
  readonly tab: string;
  readonly at: number;
}

type Listener = (appId: number) => void;

let pending: PendingTabRequest | null = null;
let lastId = 0;
const listeners = new Set<Listener>();

/** Ask the page of *appId* to open *tab* (a `romTabFor` id), replacing any earlier request. */
export function requestRomTab(appId: number, tab: string, now: number = Date.now()): void {
  lastId += 1;
  pending = { id: lastId, appId, tab, at: now };
  for (const listener of [...listeners]) listener(appId);
}

/**
 * The request for *appId*, consumed, with its tab resolved by `romTabFor` (so a
 * pane name such as "achievements" opens the tab that holds it); null when there
 * is none, it is for another app, it expired, or it names no tab.
 */
export function takeRomTabRequest(appId: number, now: number = Date.now()): RomTabReveal | null {
  if (pending?.appId !== appId) return null;
  const request = pending;
  pending = null;
  const tab = romTabFor(request.tab);
  return tab && now - request.at <= ROM_TAB_REQUEST_TTL_MS ? { id: request.id, tab } : null;
}

/** Be told the appId of each new request. Returns the unsubscribe function. */
export function onRomTabRequest(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test-only: forget the pending request and every listener. */
export function _resetRomTabRequestsForTests(): void {
  pending = null;
  listeners.clear();
}
