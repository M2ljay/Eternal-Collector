import { describe, it, expect } from "vitest";
import { emulatorDisplayName } from "./emulatorNames";

describe("emulatorDisplayName", () => {
  it.each([
    ["pcsx2", "PCSX2"],
    ["PCSX2", "PCSX2"],
    [" dolphin ", "Dolphin"],
    ["melonds", "melonDS"],
    ["retroarch", "RetroArch"],
    ["retroarch-mgba", "RetroArch (mGBA)"],
    ["retroarch-snes9x_libretro", "RetroArch (Snes9x)"],
    ["retroarch-genesis_plus_gx", "RetroArch (Genesis Plus GX)"],
    ["retroarch-", "RetroArch"],
    ["retroarch-newcore", "RetroArch (newcore)"],
    ["mgba", "mGBA"],
    ["mednafen_psx_hw", "Beetle PSX HW"],
    ["gambatte_libretro", "Gambatte"],
    ["some-emulator", "some-emulator"],
  ])("names %s as %s", (input, expected) => {
    expect(emulatorDisplayName(input)).toBe(expected);
  });

  it.each([null, undefined, "", "   "])("has no name for %s", (input) => {
    expect(emulatorDisplayName(input)).toBeNull();
  });
});
