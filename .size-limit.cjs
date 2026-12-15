/* global module */
// Bundle-size gate for `pnpm size` (size-limit). The limit is a decision, not a ceiling to drift up to:
// raise it only with the reason written here.
//
// 830 KB -> 860 KB (0.33.0-win.30): the Forge bridge (game page registry and mods bridge), the mod kinds in the
// Mods panel (built-in toggles, cheat files) and the Updates & DLC section brought the bundle to about 834 KB.
// The margin is kept small so the next growth is a decision again.
//
// 860 KB -> 845 KB (0.33.0-win.31): lowered to hold a trim. The Core game page added about 8 KB; replacing
// react-icons with line icons, removing dead CSS and duplicate formatters took off about 12 KB, so the bundle went
// from 833.41 KB (win.30) to about 829 KB.
//
// 845 KB -> 870 KB (0.34.0): the two-screen ROM game view, console family collections, the achievements bridge and the
// Steam-like ROM page (win.32 to win.42) brought the bundle to 856 KB, already over the limit at win.41 although no gate
// ran on those builds; the move to eternal-collector (launcher re-home, Core as updater) and the opening gamepad focus
// add about 4 KB, to 860.3 KB. The margin is kept small so the next growth is a decision again.
//
// 870 KB -> 885 KB (0.34.4): owner rule that every black background shows Core's high-resolution starfield. Screen
// two drops its tiled SVG star layer for a verbatim copy of Core's generator (src/utils/coreStarfield.ts) drawn on a
// canvas at devicePixelRatio (CoreStars), and Play / Install take the primary-button rules (gunmetal at rest, crimson
// and a white line on focus). Together about 9.4 KB, from 869.88 KB to 879.25 KB. The margin is kept small so the next
// growth is a decision again.
//
// 885 KB -> 890 KB (0.34.6): ROM game page parity with Steam's (Core 3.4.19 queue, item W19). Game Info's
// Properties view (the ROM file, emulator and BIOS, save slots and updates moved off the main tabs, reachable from
// the cog and a Properties button), the console-style cloud saves row, Steam's four-card Community grid and the
// achievement row beside the latest unlock; the Save sync card and the save sync cloud icon went. About 5 KB,
// from 883.58 KB to 888.55 KB. The margin is kept small so the next growth is a decision again.
//
// 890 KB -> 895 KB (0.34.7): the quiet missing-BIOS warning on the play bar (Core 3.4.20 queue, item X3): its chip
// and focus rules, the component, and Properties opening at its BIOS section. About 3 KB, from 889.44 KB to
// 892.46 KB (the bundle is not minified, so the comments count). The margin is kept small so the next growth is a
// decision again.
//
// 895 KB -> 910 KB (0.34.8): every non-Play state of the ROM page's play button in Core's 126 x 42 Play slot (Core
// 3.4.20 photo Y19): the PlaySlot component, its label fitting (utils/playSlot.ts), its stylesheet, and a Windows
// branch for each of the button's ten other states. About 12.6 KB, from 892.46 KB to 905.03 KB (not minified: the
// comments count). The margin is kept small so the next growth is a decision again.
//
// 910 KB -> 930 KB (0.34.9): Core 3.4.23's review (queue AA4, AA5, AC4): the Quick Access panel in Core's rows on
// Windows (QamRows, its stylesheet, and a Windows branch beside each Decky row so the Deck keeps its look), The
// Collector's own Mods tab (count, Browse mods, Option B rows and built-in toggles), the console page's title strip and
// cover focus, and the running game's separate stop X. About 18.7 KB, from 905.03 KB to 923.72 KB (not minified: the
// comments count). The margin is kept small so the next growth is a decision again.
//
// 930 KB -> 935 KB (0.34.10): Core 3.4.24 P0 #6: Community's Walkthrough & Guides pane in Core's layout (the strip with
// Start / Resume Walkthrough, filter pills and hairline guide rows, its rows and stylesheet) in place of the four
// cards, with Core's own pane drawn when Core publishes it; and Play's place in the bar (P1 #11). About 6.6 KB, from
// 923.72 KB to 930.37 KB (not minified: the comments count). The margin is kept small so the next growth is a decision
// again.
//
// 935 KB -> 945 KB (0.34.12): Core 3.4.26: the downloads bridge for Core's Downloads page (window.__eternalCollectorDownloads:
// list, pause / resume / cancel / clear, a throttled subscribe, the per-ROM public card and the cover check, about
// 7 KB with its contract comments), the Core page sheet's refresh at plugin load (AM3) and the console page's footer
// fade (AM8). About 8 KB, from about 935 KB to 943.05 KB (not minified: the comments count). The margin is kept small
// so the next growth is a decision again.
// 945 KB -> 960 KB (0.34.14): 0.34.13 (RetroAchievements unlocks as Core toasts) had already left the bundle at
// 945.11 KB, just over the limit. Core Mark V plugin items: the BIOS check before launch (utils/biosGate.ts and the
// MissingBiosModal question), the RomM platform-name check (the known Retro slug list, utils/platformFamilyCheck.ts and
// the Console families settings section) and the ROM page slide on Core's motion tokens (utils/cubicBezier.ts). About
// 12 KB, from 945.11 KB to 957.08 KB (not minified: the comments count). The margin is kept small so the next growth is
// a decision again.
// 960 KB -> 975 KB (0.34.15): Core's plugin kit (Mark V milestone 2): the kit reader (utils/eternalKit.ts), the rows,
// toggles and toasts drawn with it (components/KitParts.tsx, QamRow, showToast) and the plain-error filter
// (utils/plainError.ts), with their contract comments. About 9 KB, from 957.08 KB to 966.27 KB (not minified: the
// comments count). The margin is kept small so the next growth is a decision again.
module.exports = [
  {
    name: "dist/index.js (raw)",
    path: "dist/index.js",
    brotli: false,
    limit: "975 KB",
  },
];
