import { getAppIdRomIdMap, getLauncherLocation, logError, logInfo } from "../api/backend";
import { getAppDetails, isRomMShortcutDetails } from "./steamShortcuts";

/**
 * Since 0.34.0 the plugin installs into `eternal-collector`, not `romm-dock`.
 * Steam's shortcuts run `bin/rom-launcher(.exe)` from the folder the plugin had
 * when it created them, so a shortcut made by a `romm-dock` build would stop
 * launching once that old folder is removed. At startup every **bound**
 * shortcut (in the backend's appId map) whose exe is under one of the old plugin
 * folders gets this build's launcher and start dir, in place — the same
 * `SetShortcutExe` / `SetShortcutStartDir` the sync's update path uses, so the
 * appId, artwork and collections stay. Launch options are not touched.
 */

function normalized(path: string): string {
  return path.replace(/^"|"$/g, "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

/** True when *exe* (as Steam stores it, possibly quoted) is inside one of *legacyDirs*. */
export function isUnderLegacyFolder(exe: string, legacyDirs: readonly string[]): boolean {
  const path = normalized(exe);
  return legacyDirs.some((dir) => {
    const root = normalized(dir);
    return root !== "" && path.startsWith(`${root}/`);
  });
}

const CONCURRENCY = 10;

/**
 * Move bound shortcuts off an old plugin folder's launcher. Returns how many were
 * moved; never throws (a failure is logged and leaves the shortcut as it was).
 */
export async function rehomeLegacyLaunchers(): Promise<number> {
  try {
    const location = await getLauncherLocation();
    if (location.legacy_plugin_dirs.length === 0) return 0;
    const appIds = Object.keys(await getAppIdRomIdMap())
      .map((key) => Number.parseInt(key, 10))
      .filter((appId) => !Number.isNaN(appId));
    let moved = 0;
    for (let i = 0; i < appIds.length; i += CONCURRENCY) {
      const batch = appIds.slice(i, i + CONCURRENCY);
      const details = await Promise.all(batch.map((appId) => getAppDetails(appId)));
      batch.forEach((appId, index) => {
        const found = details[index] ?? null;
        if (!isRomMShortcutDetails(found)) return;
        const exe = found.strShortcutExe ?? "";
        if (!isUnderLegacyFolder(exe, location.legacy_plugin_dirs)) return;
        SteamClient.Apps.SetShortcutExe(appId, location.launcher_exe);
        SteamClient.Apps.SetShortcutStartDir(appId, location.start_dir);
        moved++;
      });
    }
    if (moved > 0) logInfo(`launcher rehome: ${moved} shortcut(s) now run ${location.launcher_exe}`);
    return moved;
  } catch (e) {
    logError(`launcher rehome failed: ${e}`);
    return 0;
  }
}
