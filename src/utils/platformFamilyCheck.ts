/**
 * The RomM platform-name check: which of the user's RomM platforms Core's
 * console-family mapping does not recognise (`isKnownPlatform`), so they would
 * fall into Retro without anyone choosing it. The settings page lists them and
 * lets the user pick each one's family (`platform_families`); a platform the user
 * already picked a family for is listed too, so the pick can be changed back.
 */

import {
  FAMILY_NAMES,
  FAMILY_ORDER,
  consoleFamily,
  familyFromName,
  isConsoleFamily,
  isKnownPlatform,
  type ConsoleFamily,
} from "../theme/coreTokens";

export interface PlatformFamilyRow {
  slug: string;
  name: string;
  /** The family the platform is in now: the user's pick, else Retro. */
  family: ConsoleFamily;
  /** The family RomM's name for the platform points to, if any. */
  suggested: ConsoleFamily | undefined;
  /** The user picked the family (else it fell into Retro unchosen). */
  picked: boolean;
}

/** The platforms the check lists, in RomM's name order. */
export function platformFamilyRows(
  platforms: readonly { slug: string; name: string }[],
  picks: Readonly<Record<string, string>>,
): PlatformFamilyRow[] {
  const rows: PlatformFamilyRow[] = [];
  const seen = new Set<string>();
  for (const p of platforms) {
    const slug = p.slug.toLowerCase();
    if (!slug || seen.has(slug) || isKnownPlatform(slug)) continue;
    seen.add(slug);
    rows.push({
      slug,
      name: p.name || slug,
      family: consoleFamily(slug, picks),
      suggested: familyFromName(p.name || ""),
      picked: isConsoleFamily(picks[slug]),
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/** The platforms that fell into Retro without the user choosing it: the ones the warning counts. */
export function unconfirmedPlatforms(rows: readonly PlatformFamilyRow[]): PlatformFamilyRow[] {
  return rows.filter((r) => !r.picked);
}

/** The family after *current* in Core's order, for a row that cycles on each press. */
export function nextFamily(current: ConsoleFamily): ConsoleFamily {
  const at = FAMILY_ORDER.indexOf(current);
  return FAMILY_ORDER[(at + 1) % FAMILY_ORDER.length] ?? "retro";
}

/** The warning line in Core's words, or `""` when every platform is recognised or picked. */
export function platformFamilyWarning(rows: readonly PlatformFamilyRow[]): string {
  const open = unconfirmedPlatforms(rows);
  if (open.length === 0) return "";
  if (open.length === 1) {
    const row = open[0];
    const hint = row?.suggested ? ` Its name says ${FAMILY_NAMES[row.suggested]}.` : "";
    return `Core doesn't recognise ${row?.name ?? ""} from RomM, so it sits in Retro.${hint} Choose its console family below.`;
  }
  return `Core doesn't recognise ${open.length} consoles from RomM, so they sit in Retro. Choose each one's console family below.`;
}

/** A row's description: where the platform sits and why. */
export function platformFamilyDescription(row: PlatformFamilyRow): string {
  if (row.picked) return `RomM calls it ${row.slug}. You put it in ${FAMILY_NAMES[row.family]}. Press to change.`;
  const hint = row.suggested ? ` Its name says ${FAMILY_NAMES[row.suggested]}.` : "";
  return `RomM calls it ${row.slug}, which Core doesn't recognise, so it sits in Retro.${hint} Press to choose.`;
}
