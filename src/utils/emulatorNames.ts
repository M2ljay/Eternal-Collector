/**
 * The name a person knows an emulator by, for a RomM save's `emulator` id.
 *
 * RomM files a save under an emulator id: a standalone emulator's (`pcsx2`,
 * `dolphin`), a RetroArch core's as The Collector uploads it (`retroarch-mgba`,
 * `domain/emulator_tag.py`), or a bare core id as RomM's web player and WebDAV
 * sync write it (`mgba`, `domain/savestate_names.py`). An id this table does not
 * know is shown as it is: a wrong friendly name would be worse than the id.
 */

const NAMES: Readonly<Record<string, string>> = {
  retroarch: "RetroArch",
  pcsx2: "PCSX2",
  duckstation: "DuckStation",
  dolphin: "Dolphin",
  ppsspp: "PPSSPP",
  melonds: "melonDS",
  desmume: "DeSmuME",
  vita3k: "Vita3K",
  azahar: "Azahar",
  citra: "Citra",
  lime3ds: "Lime3DS",
  rpcs3: "RPCS3",
  shadps4: "shadPS4",
  xemu: "xemu",
  xenia: "Xenia",
  cemu: "Cemu",
  ryujinx: "Ryujinx",
  yuzu: "yuzu",
  eden: "Eden",
  citron: "Citron",
  flycast: "Flycast",
  redream: "Redream",
  mame: "MAME",
  ares: "ares",
  scummvm: "ScummVM",
  play: "Play!",
  mgba: "mGBA",
  gambatte: "Gambatte",
  sameboy: "SameBoy",
  tgbdual: "TGB Dual",
  vba_next: "VBA Next",
  vbam: "VBA-M",
  snes9x: "Snes9x",
  bsnes: "bsnes",
  "mesen-s": "Mesen-S",
  mesen: "Mesen",
  nestopia: "Nestopia",
  fceumm: "FCEUmm",
  genesis_plus_gx: "Genesis Plus GX",
  picodrive: "PicoDrive",
  blastem: "BlastEm",
  mupen64plus_next: "Mupen64Plus-Next",
  parallel_n64: "ParaLLEl N64",
  pcsx_rearmed: "PCSX ReARMed",
  swanstation: "SwanStation",
  mednafen_psx: "Beetle PSX",
  mednafen_psx_hw: "Beetle PSX HW",
  beetle_psx: "Beetle PSX",
  beetle_psx_hw: "Beetle PSX HW",
  mednafen_saturn: "Beetle Saturn",
  beetle_saturn: "Beetle Saturn",
  kronos: "Kronos",
  mednafen_pce: "Beetle PCE",
  mednafen_pce_fast: "Beetle PCE Fast",
  beetle_pce: "Beetle PCE",
  beetle_pce_fast: "Beetle PCE Fast",
  fbneo: "FBNeo",
  fbalpha: "FB Alpha",
  stella: "Stella",
  dosbox_pure: "DOSBox Pure",
};

const RETROARCH_PREFIX = "retroarch-";
const LIBRETRO_SUFFIX = "_libretro";

function withoutLibretro(core: string): string {
  return core.toLowerCase().endsWith(LIBRETRO_SUFFIX) ? core.slice(0, -LIBRETRO_SUFFIX.length) : core;
}

/** The friendly name for *emulator*, or null when there is no id to name. */
export function emulatorDisplayName(emulator: string | null | undefined): string | null {
  const raw = emulator?.trim() ?? "";
  if (!raw) return null;
  const id = raw.toLowerCase();
  const known = NAMES[id];
  if (known) return known;
  if (id.startsWith(RETROARCH_PREFIX)) {
    const core = withoutLibretro(raw.slice(RETROARCH_PREFIX.length));
    if (!core) return "RetroArch";
    return `RetroArch (${NAMES[core.toLowerCase()] ?? core})`;
  }
  return NAMES[withoutLibretro(id)] ?? raw;
}
