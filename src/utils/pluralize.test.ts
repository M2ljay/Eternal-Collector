import { describe, it, expect } from "vitest";
import { playerCountLabel, pluralize } from "./pluralize";

describe("pluralize", () => {
  it("keeps the singular form for exactly 1", () => {
    expect(pluralize(1, "game")).toBe("1 game");
    expect(pluralize(1, "platform")).toBe("1 platform");
    expect(pluralize(1, "collection")).toBe("1 collection");
  });

  it("appends 's' for 0 and for counts greater than 1", () => {
    expect(pluralize(0, "game")).toBe("0 games");
    expect(pluralize(2, "platform")).toBe("2 platforms");
    expect(pluralize(2200, "game")).toBe("2200 games");
  });
});

describe("playerCountLabel", () => {
  it("agrees with the count: one player, several players", () => {
    expect(playerCountLabel("1")).toBe("1 player");
    expect(playerCountLabel("2")).toBe("2 players");
    expect(playerCountLabel("1-4")).toBe("1-4 players");
    expect(playerCountLabel("2+")).toBe("2+ players");
    expect(playerCountLabel(" 1 ")).toBe("1 player");
  });

  it("leaves text that already names players alone and hides an empty value", () => {
    expect(playerCountLabel("1 Player")).toBe("1 Player");
    expect(playerCountLabel("")).toBeNull();
    expect(playerCountLabel("  ")).toBeNull();
    expect(playerCountLabel(null)).toBeNull();
  });
});
