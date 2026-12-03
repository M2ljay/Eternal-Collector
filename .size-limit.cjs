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
module.exports = [
  {
    name: "dist/index.js (raw)",
    path: "dist/index.js",
    brotli: false,
    limit: "870 KB",
  },
];
