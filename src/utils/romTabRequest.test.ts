import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  ROM_TAB_REQUEST_TTL_MS,
  _resetRomTabRequestsForTests,
  onRomTabRequest,
  requestRomTab,
  takeRomTabRequest,
} from "./romTabRequest";

const NOW = 1_000_000;

beforeEach(() => {
  _resetRomTabRequestsForTests();
});

describe("romTabRequest", () => {
  it("is taken once, by its own appId, with the pane resolved to its tab", () => {
    requestRomTab(7, "achievements", NOW);
    expect(takeRomTabRequest(8, NOW)).toBeNull();
    expect(takeRomTabRequest(7, NOW)).toEqual({ id: expect.any(Number), tab: "stuff" });
    expect(takeRomTabRequest(7, NOW)).toBeNull();
  });

  it("keeps a request for another appId pending", () => {
    requestRomTab(7, "community", NOW);
    takeRomTabRequest(8, NOW);
    expect(takeRomTabRequest(7, NOW)?.tab).toBe("community");
  });

  it("drops a request nobody took in time", () => {
    requestRomTab(7, "stuff", NOW);
    expect(takeRomTabRequest(7, NOW + ROM_TAB_REQUEST_TTL_MS)?.tab).toBe("stuff");
    requestRomTab(7, "stuff", NOW);
    expect(takeRomTabRequest(7, NOW + ROM_TAB_REQUEST_TTL_MS + 1)).toBeNull();
    expect(takeRomTabRequest(7, NOW)).toBeNull();
  });

  it("drops a request that names no tab", () => {
    requestRomTab(7, "nowhere", NOW);
    expect(takeRomTabRequest(7, NOW)).toBeNull();
  });

  it("replaces an earlier request and gives each its own id", () => {
    requestRomTab(7, "stuff", NOW);
    const first = takeRomTabRequest(7, NOW);
    requestRomTab(7, "stuff", NOW);
    requestRomTab(9, "gameinfo", NOW);
    expect(takeRomTabRequest(7, NOW)).toBeNull();
    const second = takeRomTabRequest(9, NOW);
    expect(second?.tab).toBe("gameinfo");
    expect(second?.id).not.toBe(first?.id);
  });

  it("tells listeners the appId of each request until they unsubscribe", () => {
    const listener = vi.fn();
    const off = onRomTabRequest(listener);
    requestRomTab(7, "stuff", NOW);
    expect(listener).toHaveBeenCalledWith(7);
    off();
    requestRomTab(8, "stuff", NOW);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
