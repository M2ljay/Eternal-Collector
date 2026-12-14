import { describe, expect, it } from "vitest";
import { consoleFamily, familyFromName, isKnownPlatform } from "../theme/coreTokens";
import {
  nextFamily,
  platformFamilyDescription,
  platformFamilyRows,
  platformFamilyWarning,
  unconfirmedPlatforms,
} from "./platformFamilyCheck";

describe("the console-family mapping", () => {
  it("knows the four families' slugs and the known Retro ones", () => {
    expect(isKnownPlatform("psx")).toBe(true);
    expect(isKnownPlatform("GBA")).toBe(true);
    expect(isKnownPlatform("arcade")).toBe(true);
    expect(isKnownPlatform("tg16")).toBe(true);
    expect(isKnownPlatform("ps2-custom")).toBe(false);
  });

  it("lets the user's pick win, and ignores a pick that is not a family", () => {
    expect(consoleFamily("ps2-custom")).toBe("retro");
    expect(consoleFamily("ps2-custom", { "ps2-custom": "playstation" })).toBe("playstation");
    expect(consoleFamily("PS2-CUSTOM", { "ps2-custom": "playstation" })).toBe("playstation");
    expect(consoleFamily("snes", { snes: "atari" })).toBe("nintendo");
  });

  it("reads the family a RomM name points to", () => {
    expect(familyFromName("Sony PlayStation 2 (Custom)")).toBe("playstation");
    expect(familyFromName("Game Boy Hacks")).toBe("nintendo");
    expect(familyFromName("Sega Mega Drive Homebrew")).toBe("sega");
    expect(familyFromName("Xbox Live Arcade")).toBe("xbox");
    expect(familyFromName("Bally Astrocade")).toBeUndefined();
  });
});

describe("platformFamilyRows", () => {
  const platforms = [
    { slug: "snes", name: "Super Nintendo" },
    { slug: "ps2-custom", name: "PlayStation 2 Custom" },
    { slug: "astrocade", name: "Bally Astrocade" },
    { slug: "ps2-custom", name: "duplicate" },
    { slug: "", name: "no slug" },
  ];

  it("lists only the platforms Core does not recognise, once each, by name", () => {
    const rows = platformFamilyRows(platforms, {});
    expect(rows.map((r) => r.slug)).toEqual(["astrocade", "ps2-custom"]);
    expect(rows[1]).toEqual({
      slug: "ps2-custom",
      name: "PlayStation 2 Custom",
      family: "retro",
      suggested: "playstation",
      picked: false,
    });
  });

  it("marks a platform the user picked a family for", () => {
    const rows = platformFamilyRows(platforms, { "ps2-custom": "playstation" });
    expect(rows.find((r) => r.slug === "ps2-custom")).toMatchObject({ family: "playstation", picked: true });
    expect(unconfirmedPlatforms(rows).map((r) => r.slug)).toEqual(["astrocade"]);
  });
});

describe("the words", () => {
  it("warns about one platform with its name and the name's hint", () => {
    const rows = platformFamilyRows([{ slug: "ps2-custom", name: "PlayStation 2 Custom" }], {});
    expect(platformFamilyWarning(rows)).toBe(
      "Core doesn't recognise PlayStation 2 Custom from RomM, so it sits in Retro. Its name says PlayStation. Choose its console family below.",
    );
  });

  it("counts several, and says nothing once every one is picked", () => {
    const platforms = [
      { slug: "a-x", name: "A" },
      { slug: "b-x", name: "B" },
    ];
    expect(platformFamilyWarning(platformFamilyRows(platforms, {}))).toContain("2 consoles from RomM");
    expect(platformFamilyWarning(platformFamilyRows(platforms, { "a-x": "retro", "b-x": "sega" }))).toBe("");
  });

  it("describes a row before and after the pick", () => {
    const [open] = platformFamilyRows([{ slug: "astrocade", name: "Bally Astrocade" }], {});
    expect(platformFamilyDescription(open!)).toBe(
      "RomM calls it astrocade, which Core doesn't recognise, so it sits in Retro. Press to choose.",
    );
    const [picked] = platformFamilyRows([{ slug: "astrocade", name: "Bally Astrocade" }], { astrocade: "retro" });
    expect(platformFamilyDescription(picked!)).toBe("RomM calls it astrocade. You put it in Retro. Press to change.");
  });

  it("cycles the families in Core's order", () => {
    expect(nextFamily("playstation")).toBe("nintendo");
    expect(nextFamily("xbox")).toBe("retro");
    expect(nextFamily("retro")).toBe("playstation");
  });
});
