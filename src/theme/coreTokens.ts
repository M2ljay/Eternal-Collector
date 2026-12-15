/**
 * The Core palette: the one source of colour for every surface this plugin draws.
 *
 * Crimson is the single accent — the selected or focused item, active toggles and
 * progress — and also the colour of a problem (error, conflict, failure). It is
 * Core's crimson `#E0314A`, the plugin kit's `colors.crimson` (Core's
 * docs/eternal/PLUGIN-KIT.md), so the plugin's accent and Core's focus bar are one
 * colour. Status colours are muted so they sit with black and gunmetal: green
 * (`success`, Core's success green, as Forge's "Ready") for done, amber for pending
 * or partial, steel for unknown; no other metallic accent. Platinum is Core's
 * line-icon colour (Steam's own game info list as Core restyles it), drawn at
 * reduced opacity.
 *
 * Contrast: `crimson` measures 4.7:1 on black and 3.8:1 on gunmetal, below the
 * 4.5:1 that body text needs on gunmetal, so crimson reaches text only as
 * `crimsonText` (6.2:1 on black, 5.0:1 on gunmetal). `crimson` itself is for bars,
 * dots, borders, underlines and fills; white on a crimson fill (a focused primary's
 * label) measures 4.46:1, Core's own pairing. Text on a green or amber fill is `black`.
 */
export const core = {
  black: "#000000",
  gunmetal: "#1A1D21",
  gunmetalRaised: "#2A2F36",
  steel: "#C9D1D9",
  platinum: "#D6DCE4",
  hint: "#9AA4AE",
  white: "#FFFFFF",
  text: "#E6EAEE",
  crimson: "#E0314A",
  crimsonText: "#EA5A68",
  success: "#6FA37F",
  warning: "#C98B4A",
  neutral: "#C9D1D9",
} as const;

export type CoreColor = (typeof core)[keyof typeof core];

/**
 * Core's corner rule, the "middle ground" (Core's `CORE_RADII`, CORE-UI.md "Corners"):
 * panels and cards 8px, things you touch (buttons, rows, tabs) 9px, covers and
 * tiles 10px, chips and badges 4px, a progress track 3px. Square only for what is
 * anchored to the screen's edges (the play bar).
 */
export const coreRadii = { panel: 8, control: 9, tile: 10, small: 4, track: 3 } as const;

/**
 * Core's motion tokens for a move across the screen (Core's `coreMotion3425.ts`):
 * the out-curve every Core glide and drift uses, `cubic-bezier(0.22, 1, 0.36, 1)`,
 * at the length of the Library's tab drift (`DRIFT.outMs`, 380 ms). The ROM page's
 * slide between its two screens runs on these.
 */
export const coreMotion = {
  slideMs: 380,
  easeOut: [0.22, 1, 0.36, 1] as const,
} as const;

/** `rgba()` of a palette colour, for tinted fills and translucent glass. */
export function tint(color: CoreColor, alpha: number): string {
  const r = Number.parseInt(color.slice(1, 3), 16);
  const g = Number.parseInt(color.slice(3, 5), 16);
  const b = Number.parseInt(color.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Console-family tones, as Core UI paints the Library's tabs and tiles (Core's
 * `CORE_FAMILY_TONES`). A platform chip is filled with its family's tone and
 * carries black text; a platform outside the four families is "retro".
 */
export const familyTones = {
  playstation: "#6E8CB8",
  nintendo: "#B07A84",
  sega: "#5E9E9A",
  xbox: "#7FA36B",
  retro: "#8F7CB0",
} as const;

export type ConsoleFamily = keyof typeof familyTones;

const FAMILY_SLUGS: Record<Exclude<ConsoleFamily, "retro">, readonly string[]> = {
  playstation: ["psx", "ps", "ps2", "ps3", "ps4", "ps5", "psp", "psvita"],
  nintendo: [
    "nes",
    "famicom",
    "fds",
    "snes",
    "sfam",
    "n64",
    "gb",
    "gbc",
    "gba",
    "nds",
    "nintendo-dsi",
    "3ds",
    "n3ds",
    "ngc",
    "wii",
    "wiiu",
    "switch",
    "virtualboy",
    "pokemon-mini",
    "satellaview",
    "sufami-turbo",
    "64dd",
    "new-nintendo-3ds",
    "g-and-w",
    "game-and-watch",
    "wiiware",
  ],
  sega: [
    "genesis",
    "genesis-slash-megadrive",
    "megadrive",
    "sms",
    "gamegear",
    "sega32",
    "segacd",
    "saturn",
    "dc",
    "sg1000",
    "sega-pico",
    "naomi",
  ],
  xbox: ["xbox", "xbox360", "xboxone"],
};

/** The console families in Core's Library-tab order, with their names. */
export const FAMILY_ORDER: readonly ConsoleFamily[] = ["playstation", "nintendo", "sega", "xbox", "retro"];
export const FAMILY_NAMES: Record<ConsoleFamily, string> = {
  playstation: "PlayStation",
  nintendo: "Nintendo",
  sega: "Sega",
  xbox: "Xbox",
  retro: "Retro",
};

/**
 * RomM platform slugs Core's Library knows to be Retro: the makers outside the four
 * families (arcade, SNK, NEC, Atari, Bandai, the home computers and the rest), as
 * RomM names them after IGDB. A slug outside these and the four families is one
 * Core does not recognise (`isKnownPlatform`); it still lands in Retro, but the
 * settings page asks the user to confirm or pick its family.
 */
export const KNOWN_RETRO_SLUGS: readonly string[] = [
  "arcade",
  "mame",
  "fbneo",
  "cps1",
  "cps2",
  "cps3",
  "neogeoaes",
  "neogeomvs",
  "neo-geo-cd",
  "neo-geo-pocket",
  "neo-geo-pocket-color",
  "ngp",
  "ngpc",
  "tg16",
  "turbografx16--1",
  "turbografx-cd",
  "pce",
  "pc-engine",
  "pcfx",
  "supergrafx",
  "atari2600",
  "atari5200",
  "atari7800",
  "atari8bit",
  "atari-st",
  "lynx",
  "jaguar",
  "atari-jaguar-cd",
  "colecovision",
  "intellivision",
  "odyssey-2",
  "vectrex",
  "wonderswan",
  "wonderswan-color",
  "3do",
  "cdi",
  "philips-cd-i",
  "amiga",
  "amiga-cd32",
  "c64",
  "commodore-64",
  "vic-20",
  "msx",
  "msx2",
  "zxs",
  "zx-spectrum",
  "amstrad-cpc",
  "acpc",
  "dos",
  "win",
  "windows",
  "pc",
  "scummvm",
  "pico-8",
  "pico",
  "channel-f",
  "fairchild-channel-f",
  "gamate",
  "supervision",
  "watara-supervision",
  "mega-duck-slash-cougar-boy",
  "arduboy",
  "uzebox",
  "j2me",
  "openbor",
  "x68000",
  "sharp-x68000",
  "pc-8800-series",
  "pc-9800-series",
  "fm-towns",
];

/** The console families a platform can be put in (the four makers and Retro). */
export function isConsoleFamily(value: unknown): value is ConsoleFamily {
  return typeof value === "string" && (FAMILY_ORDER as readonly string[]).includes(value);
}

/**
 * The console family a RomM platform slug belongs to. Everything outside the four
 * makers is Retro (arcade, Neo Geo and the Neo Geo Pocket, SNK, TurboGrafx and
 * PC Engine, Atari, the home computers), as in Core's Library tabs. The user's own
 * pick for the slug (*picks*, the `platform_families` setting) wins.
 */
export function consoleFamily(platformSlug: string, picks?: Readonly<Record<string, string>>): ConsoleFamily {
  const slug = platformSlug.toLowerCase();
  const picked = picks?.[slug];
  if (isConsoleFamily(picked)) return picked;
  for (const [family, slugs] of Object.entries(FAMILY_SLUGS) as [ConsoleFamily, readonly string[]][]) {
    if (slugs.includes(slug)) return family;
  }
  return "retro";
}

/** Whether Core's mapping knows the slug: one of the four families' or a known Retro slug. */
export function isKnownPlatform(platformSlug: string): boolean {
  const slug = platformSlug.toLowerCase();
  return KNOWN_RETRO_SLUGS.includes(slug) || Object.values(FAMILY_SLUGS).some((slugs) => slugs.includes(slug));
}

/**
 * The family a platform's RomM *name* points to, when its slug is unknown:
 * "Sony PlayStation 2 (Custom)" reads PlayStation. `undefined` when the name names
 * none of the four makers' consoles.
 */
export function familyFromName(name: string): Exclude<ConsoleFamily, "retro"> | undefined {
  const n = name.toLowerCase();
  if (/\b(playstation|psx|ps[1-5]|psp|ps ?vita|sony)\b/.test(n)) return "playstation";
  if (/\b(nintendo|famicom|game ?boy|gamecube|wii|switch|virtual boy|nes|snes|n64|ds|3ds)\b/.test(n)) return "nintendo";
  if (/\b(sega|genesis|mega ?drive|master system|game gear|saturn|dreamcast|32x|mega-cd|sega cd)\b/.test(n))
    return "sega";
  if (/\b(xbox|microsoft)\b/.test(n)) return "xbox";
  return undefined;
}
