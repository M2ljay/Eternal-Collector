/** The canvas of Core's starfield on the ROM page's screen two, drawn by `CoreStars` when Core's own canvas is not in the
 * page. Its own module, free of imports, so the console page can draw `CoreStars` without loading the ROM page's
 * stylesheet (and Steam's class maps behind it). */
export const CORE_STARS_CLASS = "romm-core-stars";
