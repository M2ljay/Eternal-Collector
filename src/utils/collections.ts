/**
 * The plugin's own Steam collections, managed through Steam's internal
 * collectionStore.
 *
 * Ownership is the backend's record of Steam collection ids, never a name: a
 * collection with no record is the user's, and nothing here renames, refills or
 * deletes it, whatever it is called. See "Collection management" in
 * docs/architecture/steam-non-steam-shortcuts.md.
 */

import {
  finishSteamCollectionAdoption,
  forgetOwnedSteamCollection,
  getFamilyCollectionGames,
  getInstalledRomAppIds,
  getOwnedSteamCollections,
  logError,
  logInfo,
  logWarn,
  recordOwnedSteamCollection,
} from "../api/backend";
import { isRomMAppId } from "../patches/gameDetailPatch";
import type { CollectionNameStyle, OwnedSteamCollection, SteamCollectionFamily } from "../types";
import { consoleFamily, FAMILY_NAMES, FAMILY_ORDER, type ConsoleFamily } from "../theme/coreTokens";
import { familyOfSource } from "./familyCollections";

let _hostname = "";

export async function getHostname(): Promise<string> {
  if (_hostname) return _hostname;
  try {
    const info = await SteamClient.System.GetSystemInfo();
    _hostname = info.sHostname || "unknown";
  } catch {
    _hostname = "unknown";
  }
  return _hostname;
}

/** The source name of the one collection of ROMs installed on this device. */
export const INSTALLED_COLLECTION_SOURCE = "Installed ROMs";

/** The suffix a collection gets when the name it wants is already taken. */
export const NAME_TAKEN_SUFFIX = "RomM";
const MAX_SUFFIX_ATTEMPTS = 9;

export interface CollectionMaps {
  platformAppIds: Record<string, number[]>;
  rommCollectionAppIds: Record<string, number[]>;
  /**
   * A cancelled run's maps list only the sources it reached, so they are not
   * the complete active set and the stale cleanup must not run.
   */
  cancelled: boolean;
}

interface Source {
  family: SteamCollectionFamily;
  name: string;
  appIds: number[];
}

interface Ownership {
  style: CollectionNameStyle;
  adoptionDone: boolean;
  hostname: string;
  byId: Map<string, OwnedSteamCollection>;
  byKey: Map<string, OwnedSteamCollection>;
  platformRenames: Record<string, string>;
}

function sourceKey(family: SteamCollectionFamily, name: string): string {
  return `${family}:${name.toLowerCase()}`;
}

function plainCollectionNames(): boolean {
  return navigator.userAgent.includes("Windows");
}

/**
 * The name the plugin has always given a source on this OS. The installed
 * collection is named like a platform: no brackets, which mark a RomM collection.
 */
export function classicCollectionName(family: SteamCollectionFamily, source: string, hostname: string): string {
  const label = family === "romm" ? `[${source}]` : source;
  if (plainCollectionNames()) return label;
  return `RomM: ${label} (${hostname})`;
}

export function wantedCollectionName(
  style: CollectionNameStyle,
  family: SteamCollectionFamily,
  source: string,
  hostname: string,
): string {
  return style === "clean" ? source : classicCollectionName(family, source, hostname);
}

/** Names this device may have used for a source before ownership was recorded. */
function preRecordNames(family: SteamCollectionFamily, source: string, hostname: string): string[] {
  const label = family === "romm" ? `[${source}]` : source;
  const names = [classicCollectionName(family, source, hostname), `RomM: ${label} (${hostname})`, `RomM: ${label}`];
  return names.filter((name, i) => names.findIndex((n) => n.toLowerCase() === name.toLowerCase()) === i);
}

function liveCollections(): SteamCollection[] {
  return collectionStore.userCollections;
}

function liveById(id: string): SteamCollection | undefined {
  return liveCollections().find((c) => c.id === id);
}

/** Case-insensitive: Steam folds collection names by case (#1569). */
function liveByName(name: string): SteamCollection[] {
  const target = name.toLowerCase();
  return liveCollections().filter((c) => c.displayName.toLowerCase() === target);
}

/** True for a non-empty collection whose every app is a RomM shortcut. */
function isRomMOnlyCollection(c: SteamCollection): boolean {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- `allApps` is a Steam-internal mobx field; a collection that has not loaded its apps yet must read as empty, not throw.
  const apps = c.allApps || [];
  return apps.length > 0 && apps.every((a) => isRomMAppId(a.appid));
}

function getOverviews(appIds: number[]): AppStoreOverview[] {
  const overviews: AppStoreOverview[] = [];
  for (const appId of appIds) {
    if (typeof appStore !== "undefined") {
      const overview = appStore.GetAppOverviewByAppID(appId);
      if (overview) {
        overviews.push(overview);
        continue;
      }
    }
    overviews.push({ appid: appId, display_name: "", strDisplayName: "" });
  }
  return overviews;
}

async function loadOwnership(): Promise<Ownership | null> {
  try {
    const answer = await getOwnedSteamCollections();
    if (!answer.success) {
      logWarn(`Steam collections left alone: the ownership record could not be read (${answer.message ?? ""})`);
      return null;
    }
    const byId = new Map<string, OwnedSteamCollection>();
    const byKey = new Map<string, OwnedSteamCollection>();
    for (const record of answer.collections) {
      byId.set(record.collection_id, record);
      byKey.set(sourceKey(record.family, record.source_name), record);
    }
    return {
      style: answer.name_style === "clean" ? "clean" : "classic",
      adoptionDone: answer.adoption_done,
      hostname: await getHostname(),
      byId,
      byKey,
      platformRenames: answer.platform_renames ?? {},
    };
  } catch (e) {
    logWarn(`Steam collections left alone: the ownership record could not be read (${e})`);
    return null;
  }
}

async function record(
  ownership: Ownership,
  collectionId: string,
  family: SteamCollectionFamily,
  sourceName: string,
  displayName: string,
  yieldedTo: string | null,
): Promise<boolean> {
  try {
    const result = await recordOwnedSteamCollection(collectionId, family, sourceName, displayName, yieldedTo);
    if (!result.success) {
      logError(`Could not record Steam collection "${displayName}" as the plugin's: ${result.message ?? ""}`);
      return false;
    }
  } catch (e) {
    logError(`Could not record Steam collection "${displayName}" as the plugin's: ${e}`);
    return false;
  }
  const entry: OwnedSteamCollection = {
    collection_id: collectionId,
    family,
    source_name: sourceName,
    display_name: displayName,
    yielded_to: yieldedTo,
  };
  const key = sourceKey(family, sourceName);
  const previous = ownership.byKey.get(key);
  if (previous && previous.collection_id !== collectionId) ownership.byId.delete(previous.collection_id);
  const sameCollection = ownership.byId.get(collectionId);
  if (sameCollection) ownership.byKey.delete(sourceKey(sameCollection.family, sameCollection.source_name));
  ownership.byId.set(collectionId, entry);
  ownership.byKey.set(key, entry);
  return true;
}

async function forget(ownership: Ownership, owned: OwnedSteamCollection): Promise<void> {
  try {
    const result = await forgetOwnedSteamCollection(owned.collection_id);
    if (!result.success) {
      logError(`Could not forget Steam collection "${owned.display_name}": ${result.message ?? ""}`);
      return;
    }
  } catch (e) {
    logError(`Could not forget Steam collection "${owned.display_name}": ${e}`);
    return;
  }
  ownership.byId.delete(owned.collection_id);
  ownership.byKey.delete(sourceKey(owned.family, owned.source_name));
}

/**
 * Delete one owned collection, then forget it. The record goes only once the
 * collection is gone, so a failed delete leaves it owned and retried later.
 */
async function deleteOwned(ownership: Ownership, owned: OwnedSteamCollection, signal?: AbortSignal): Promise<void> {
  const live = liveById(owned.collection_id);
  if (live) {
    if (signal?.aborted) return;
    logInfo(`Deleting collection "${live.displayName}" (id=${live.id})`);
    try {
      await live.Delete();
    } catch (e) {
      logError(`Failed to delete collection "${live.displayName}": ${e}`);
      return;
    }
  }
  await forget(ownership, owned);
}

/**
 * Move each platform collection recorded under RomM's name for its platform to
 * the name the plugin shows instead ("PlayStation" → "PlayStation 1"). Only the
 * record moves — the same Steam collection, by id — so the reconcile that follows
 * renames it through the usual rename path, and a stale cleanup never sees it as
 * a source that went away. Runs before anything reads the record by source.
 */
async function followPlatformRenames(ownership: Ownership, signal?: AbortSignal): Promise<void> {
  for (const [rommName, shownName] of Object.entries(ownership.platformRenames)) {
    if (signal?.aborted) return;
    const owned = ownership.byKey.get(sourceKey("platform", rommName));
    if (!owned || ownership.byKey.has(sourceKey("platform", shownName))) continue;
    logInfo(`Collection "${owned.display_name}" now belongs to platform "${shownName}" (RomM calls it "${rommName}")`);
    await record(ownership, owned.collection_id, "platform", shownName, owned.display_name, owned.yielded_to);
  }
}

/**
 * Bring this device's pre-record collections under the record, once. A
 * collection is adopted only under a name this device used for the source, and
 * only when it carries the plugin's own "RomM: " prefix or holds nothing but
 * RomM shortcuts — so a user's collection that merely shares a name stays theirs.
 */
async function adoptPreRecordCollections(ownership: Ownership, sources: Source[], signal?: AbortSignal): Promise<void> {
  for (const source of sources) {
    if (signal?.aborted) return;
    if (ownership.byKey.has(sourceKey(source.family, source.name))) continue;
    for (const name of preRecordNames(source.family, source.name, ownership.hostname)) {
      const candidate = liveByName(name).find((c) => !ownership.byId.has(c.id));
      if (!candidate) continue;
      if (!name.toLowerCase().startsWith("romm: ") && !isRomMOnlyCollection(candidate)) {
        logInfo(`Not adopting "${candidate.displayName}": it holds games that are not RomM shortcuts`);
        continue;
      }
      logInfo(`Adopting existing collection "${candidate.displayName}" as the plugin's`);
      await record(ownership, candidate.id, source.family, source.name, candidate.displayName, null);
      break;
    }
  }
}

interface PickedName {
  name: string;
  yieldedTo: string | null;
}

/**
 * The name a source's collection gets: the wanted one when it is free, else the
 * wanted one with a suffix. A name is taken when another live collection holds
 * it, or another source already took it in this run.
 */
function pickName(
  ownership: Ownership,
  wanted: string,
  owned: SteamCollection | undefined,
  reserved: Set<string>,
): PickedName | null {
  let yieldedTo: string | null = null;
  for (let attempt = 0; attempt <= MAX_SUFFIX_ATTEMPTS; attempt++) {
    const suffix =
      attempt === 0 ? "" : attempt === 1 ? ` (${NAME_TAKEN_SUFFIX})` : ` (${NAME_TAKEN_SUFFIX} ${attempt})`;
    const name = `${wanted}${suffix}`;
    if (reserved.has(name.toLowerCase())) continue;
    const holders = liveByName(name).filter((c) => c.id !== owned?.id);
    if (holders.length === 0) return { name, yieldedTo };
    const userHolder = holders.find((c) => !ownership.byId.has(c.id));
    if (attempt === 0 && userHolder) yieldedTo = userHolder.displayName;
  }
  return null;
}

/** Create a collection holding exactly *overviews* and return it, or null if aborted. */
async function createCollection(
  name: string,
  overviews: AppStoreOverview[],
  signal?: AbortSignal,
): Promise<SteamCollection | null> {
  const collection = collectionStore.NewUnsavedCollection(name, undefined, []);
  if (signal?.aborted) return null;
  collection.AsDragDropCollection().AddApps(overviews);
  if (signal?.aborted) return null;
  await collection.Save();
  return liveById(collection.id) ?? liveByName(name)[0] ?? collection;
}

/** Point an owned collection at exactly *overviews*. False means aborted mid-write. */
async function replaceCollectionApps(
  existing: SteamCollection,
  overviews: AppStoreOverview[],
  signal?: AbortSignal,
): Promise<boolean> {
  const existingApps = existing.allApps;
  if (existingApps.length > 0) {
    if (signal?.aborted) return false;
    existing.AsDragDropCollection().RemoveApps(existingApps);
  }
  if (signal?.aborted) return false;
  existing.AsDragDropCollection().AddApps(overviews);
  if (signal?.aborted) return false;
  await existing.Save();
  return true;
}

/**
 * Rename in place, keeping Steam's collection id and membership. The collection
 * object Steam hands out (src/types/steam.d.ts) has no rename method. Setting
 * its internal `m_strName` and saving is an unverified guess at where Steam
 * keeps the name, so the rename only counts when the store then reports the new
 * name; otherwise the old name is put back and the caller falls back to a copy.
 */
async function renameInPlace(collection: SteamCollection, name: string): Promise<boolean> {
  const internal = collection as unknown as { m_strName?: unknown };
  if (typeof internal.m_strName !== "string") return false;
  const previous = internal.m_strName;
  internal.m_strName = name;
  try {
    await collection.Save();
  } catch (e) {
    internal.m_strName = previous;
    logWarn(`Renaming collection "${previous}" in place failed: ${e}`);
    return false;
  }
  const after = liveById(collection.id) ?? collection;
  if (after.displayName.toLowerCase() === name.toLowerCase()) return true;
  internal.m_strName = previous;
  await collection.Save();
  return false;
}

/**
 * Rename an owned collection. In place where Steam allows it; otherwise a new
 * collection takes a copy of every game in the old one, is recorded, and only
 * then is the old one deleted — so its games exist in the new collection before
 * the old one goes. Returns the collection now carrying *name*, or null.
 */
async function renameOwned(
  ownership: Ownership,
  source: Source,
  owned: SteamCollection,
  name: string,
  yieldedTo: string | null,
  signal?: AbortSignal,
): Promise<SteamCollection | null> {
  logInfo(`Renaming collection "${owned.displayName}" to "${name}"`);
  if (await renameInPlace(owned, name)) return owned;
  if (signal?.aborted) return null;
  const copy = await createCollection(name, owned.allApps, signal);
  if (!copy) return null;
  if (!(await record(ownership, copy.id, source.family, source.name, copy.displayName, yieldedTo))) {
    logWarn(`Collection "${name}" was made but could not be recorded; "${owned.displayName}" is kept`);
    return null;
  }
  if (signal?.aborted) return copy;
  try {
    await owned.Delete();
  } catch (e) {
    logWarn(`Collection "${owned.displayName}" was replaced by "${name}" but could not be deleted: ${e}`);
  }
  return copy;
}

async function reconcileSource(
  ownership: Ownership,
  source: Source,
  reserved: Set<string>,
  signal?: AbortSignal,
): Promise<void> {
  const recorded = ownership.byKey.get(sourceKey(source.family, source.name));
  const owned = recorded ? liveById(recorded.collection_id) : undefined;
  const wanted = wantedCollectionName(ownership.style, source.family, source.name, ownership.hostname);
  const picked = pickName(ownership, wanted, owned, reserved);
  if (!picked) {
    logWarn(`No free collection name for "${source.name}": "${wanted}" and its suffixed forms are all taken`);
    return;
  }
  reserved.add(picked.name.toLowerCase());
  if (picked.yieldedTo) {
    logWarn(
      `"${picked.yieldedTo}" is your own collection, so the plugin's collection for "${source.name}" is "${picked.name}"`,
    );
  }
  const overviews = getOverviews(source.appIds);

  let target: SteamCollection | null;
  if (owned) {
    target =
      owned.displayName.toLowerCase() === picked.name.toLowerCase()
        ? owned
        : await renameOwned(ownership, source, owned, picked.name, picked.yieldedTo, signal);
    if (!target || signal?.aborted) return;
    logInfo(`Updating collection "${target.displayName}" with ${source.appIds.length} apps`);
    if (!(await replaceCollectionApps(target, overviews, signal))) return;
  } else {
    logInfo(`Creating collection "${picked.name}" with ${source.appIds.length} apps`);
    target = await createCollection(picked.name, overviews, signal);
    if (!target) return;
  }

  const current = ownership.byKey.get(sourceKey(source.family, source.name));
  const unchanged =
    current?.collection_id === target.id &&
    current.display_name === target.displayName &&
    current.source_name === source.name &&
    current.yielded_to === picked.yieldedTo;
  if (!unchanged) {
    await record(ownership, target.id, source.family, source.name, target.displayName, picked.yieldedTo);
  }
}

/**
 * Delete the recorded platform and RomM collections a sync no longer has a
 * source for. The installed and console-family collections are not sync
 * sources, so they never read as stale here; their own reconcile and their
 * settings decide their life.
 */
async function removeStaleOwned(ownership: Ownership, sources: Source[], signal?: AbortSignal): Promise<void> {
  const active = new Set(sources.map((s) => sourceKey(s.family, s.name)));
  for (const owned of [...ownership.byId.values()]) {
    if (signal?.aborted) return;
    if (owned.family === "installed" || owned.family === "console_family") continue;
    if (active.has(sourceKey(owned.family, owned.source_name))) continue;
    logInfo(`Removing stale collection "${owned.display_name}"`);
    await deleteOwned(ownership, owned, signal);
  }
}

function sourcesOf(maps: CollectionMaps): Source[] {
  return [
    ...Object.entries(maps.platformAppIds).map(([name, appIds]) => ({ family: "platform" as const, name, appIds })),
    ...Object.entries(maps.rommCollectionAppIds).map(([name, appIds]) => ({ family: "romm" as const, name, appIds })),
  ];
}

let writeChain: Promise<void> = Promise.resolve();

/**
 * Run collection writes one at a time. Two passes that both read the record
 * before either wrote it would each create a collection for the same source,
 * and the one whose record lost would be left unrecorded — the user's, as far
 * as every later run can tell.
 */
function serialized(work: () => Promise<void>): Promise<void> {
  const run = writeChain.then(work, work);
  writeChain = run.catch(() => undefined);
  return run;
}

/**
 * Bring the plugin's Steam collections in line with one sync's maps.
 *
 * Only recorded collections are renamed, refilled or deleted. The stale cleanup
 * runs before the writes, so a freed name is available to them, and only on a
 * run that was not cancelled. The one-time adoption of pre-record collections
 * is marked done only after such a run.
 */
export function reconcileSteamCollections(maps: CollectionMaps, signal?: AbortSignal): Promise<void> {
  return serialized(() => reconcileFromMaps(maps, signal));
}

async function reconcileFromMaps(maps: CollectionMaps, signal?: AbortSignal): Promise<void> {
  try {
    if (typeof collectionStore === "undefined") {
      logWarn("collectionStore not available, skipping collections");
      return;
    }
    const ownership = await loadOwnership();
    if (!ownership || signal?.aborted) return;
    const sources = sourcesOf(maps);

    await followPlatformRenames(ownership, signal);
    if (!ownership.adoptionDone) await adoptPreRecordCollections(ownership, sources, signal);
    if (!maps.cancelled) await removeStaleOwned(ownership, sources, signal);

    const reserved = new Set<string>();
    for (const source of sources) {
      if (signal?.aborted) return;
      try {
        await reconcileSource(ownership, source, reserved, signal);
      } catch (e) {
        logError(`Failed to save collection for "${source.name}": ${e}`);
      }
    }

    if (!maps.cancelled && !ownership.adoptionDone && !signal?.aborted) {
      await finishSteamCollectionAdoption();
    }
  } catch (e) {
    logError(`Failed to manage RomM collections: ${e}`);
  }
}

/** Delete the plugin's own collection for one platform, if it has one. */
export function clearPlatformCollection(platformName: string, signal?: AbortSignal): Promise<void> {
  return serialized(() => clearPlatform(platformName, signal));
}

async function clearPlatform(platformName: string, signal?: AbortSignal): Promise<void> {
  try {
    if (typeof collectionStore === "undefined") {
      logWarn("collectionStore not available, cannot clear platform collection");
      return;
    }
    const ownership = await loadOwnership();
    if (!ownership || signal?.aborted) return;
    await followPlatformRenames(ownership, signal);
    const owned = ownership.byKey.get(sourceKey("platform", platformName));
    if (!owned) {
      logInfo(`The plugin owns no collection for "${platformName}", nothing to clear`);
      return;
    }
    await deleteOwned(ownership, owned, signal);
  } catch (e) {
    logError(`Failed to clear platform collection: ${e}`);
  }
}

/** Delete every collection the plugin owns on this device. */
export function clearAllRomMCollections(signal?: AbortSignal): Promise<void> {
  return serialized(() => clearAll(signal));
}

async function clearAll(signal?: AbortSignal): Promise<void> {
  try {
    if (typeof collectionStore === "undefined") {
      logWarn("collectionStore not available, cannot clear collections");
      return;
    }
    const ownership = await loadOwnership();
    if (!ownership || signal?.aborted) return;
    logInfo(`Deleting ${ownership.byId.size} collections the plugin owns`);
    for (const owned of [...ownership.byId.values()]) {
      if (signal?.aborted) return;
      await deleteOwned(ownership, owned, signal);
    }
  } catch (e) {
    logError(`Failed to clear collections: ${e}`);
  }
}

/** How long the startup reconcile waits for Steam to load its collections. */
const STORE_WAIT_MS = 30_000;
const STORE_POLL_MS = 1_000;

/**
 * At plugin start Steam may not have loaded its collections or shortcuts yet.
 * A recorded collection that is merely not loaded would read as deleted and be
 * made again, leaving the real one unrecorded, so wait (bounded) until the
 * shortcuts are loaded and the recorded collection, if any, is live.
 */
async function waitForStore(recordedId: string | undefined, signal?: AbortSignal): Promise<void> {
  const deadline = Date.now() + STORE_WAIT_MS;
  while (Date.now() < deadline && !signal?.aborted) {
    const shortcutsLoaded = collectionStore.deckDesktopApps !== undefined;
    if (shortcutsLoaded && (!recordedId || liveById(recordedId))) return;
    await new Promise((resolve) => setTimeout(resolve, STORE_POLL_MS));
  }
}

export interface InstalledReconcileOptions {
  /** Set by the plugin-start reconcile, when Steam's stores may still be loading. */
  waitForSteam?: boolean;
  signal?: AbortSignal;
}

async function reconcileInstalled(options: InstalledReconcileOptions): Promise<void> {
  const { signal } = options;
  try {
    if (typeof collectionStore === "undefined") {
      logWarn("collectionStore not available, skipping the installed collection");
      return;
    }
    const answer = await getInstalledRomAppIds();
    if (!answer.success) {
      logWarn(`Installed collection left alone: installed ROMs could not be read (${answer.message ?? ""})`);
      return;
    }
    const ownership = await loadOwnership();
    if (!ownership || signal?.aborted) return;
    const recorded = ownership.byKey.get(sourceKey("installed", INSTALLED_COLLECTION_SOURCE));
    if (!answer.enabled) {
      if (recorded) {
        logInfo(`The installed collection is switched off, deleting "${recorded.display_name}"`);
        await deleteOwned(ownership, recorded, signal);
      }
      return;
    }
    if (options.waitForSteam) await waitForStore(recorded?.collection_id, signal);
    if (signal?.aborted) return;
    const source: Source = { family: "installed", name: INSTALLED_COLLECTION_SOURCE, appIds: answer.app_ids };
    await reconcileSource(ownership, source, new Set<string>(), signal);
  } catch (e) {
    logError(`Failed to update the installed collection: ${e}`);
  }
}

/**
 * The ROM shortcuts of each console family present, in shelf order, with the
 * family's collection name. *picks* are the user's `{slug: family}` choices
 * (`platform_families`), which win over the slug mapping.
 */
export function familySources(
  games: readonly { app_id: number; platform_slug: string }[],
  picks?: Readonly<Record<string, string>>,
): Source[] {
  const byFamily = new Map<ConsoleFamily, number[]>();
  for (const game of games) {
    const family = consoleFamily(game.platform_slug, picks);
    byFamily.set(family, [...(byFamily.get(family) ?? []), game.app_id]);
  }
  return FAMILY_ORDER.filter((f) => byFamily.has(f)).map((f) => ({
    family: "console_family" as const,
    name: FAMILY_NAMES[f],
    appIds: byFamily.get(f) ?? [],
  }));
}

async function reconcileFamilies(options: InstalledReconcileOptions): Promise<void> {
  const { signal } = options;
  try {
    if (typeof collectionStore === "undefined") {
      logWarn("collectionStore not available, skipping the console family collections");
      return;
    }
    const answer = await getFamilyCollectionGames();
    if (!answer.success) {
      logWarn(`Family collections left alone: the ROM shortcuts could not be read (${answer.message ?? ""})`);
      return;
    }
    const ownership = await loadOwnership();
    if (!ownership || signal?.aborted) return;
    const recorded = [...ownership.byId.values()].filter((o) => o.family === "console_family");
    const sources = answer.enabled ? familySources(answer.games, answer.platform_families) : [];
    const wanted = new Set(sources.map((s) => sourceKey(s.family, s.name)));
    for (const owned of recorded) {
      if (signal?.aborted) return;
      if (wanted.has(sourceKey(owned.family, owned.source_name)) && familyOfSource(owned.source_name)) continue;
      logInfo(
        answer.enabled
          ? `No ${owned.source_name} games any more, deleting "${owned.display_name}"`
          : `The family collections are switched off, deleting "${owned.display_name}"`,
      );
      await deleteOwned(ownership, owned, signal);
    }
    if (sources.length === 0) return;
    if (options.waitForSteam) await waitForStore(recorded[0]?.collection_id, signal);
    const reserved = new Set<string>();
    for (const source of sources) {
      if (signal?.aborted) return;
      try {
        await reconcileSource(ownership, source, reserved, signal);
      } catch (e) {
        logError(`Failed to save the ${source.name} family collection: ${e}`);
      }
    }
  } catch (e) {
    logError(`Failed to update the console family collections: ${e}`);
  }
}

/**
 * Make the plugin's installed collection hold exactly the shortcuts whose ROM
 * is installed on this device, and each console-family collection exactly the
 * family's ROM shortcuts; delete them (through the record) when their setting is
 * off, and a family's when it has no games. Writes only recorded collections,
 * like every source.
 */
export function reconcileInstalledRomsCollection(options: InstalledReconcileOptions = {}): Promise<void> {
  return serialized(async () => {
    await reconcileInstalled(options);
    await reconcileFamilies(options);
  });
}

/** The console-family collections alone, for their setting. */
export function reconcileFamilyCollections(options: InstalledReconcileOptions = {}): Promise<void> {
  return serialized(() => reconcileFamilies(options));
}

const INSTALLED_UPDATE_DEBOUNCE_MS = 750;
let installedUpdateTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Ask for an installed-collection reconcile soon. Several install changes in a
 * row (a bulk uninstall, a cleanup run) collapse into one pass.
 */
export function requestInstalledRomsCollectionUpdate(): void {
  if (installedUpdateTimer !== null) clearTimeout(installedUpdateTimer);
  installedUpdateTimer = setTimeout(() => {
    installedUpdateTimer = null;
    void reconcileInstalledRomsCollection();
  }, INSTALLED_UPDATE_DEBOUNCE_MS);
}

/**
 * Follow the frontend's install-change events: an adoption, a version switch,
 * a removed-game cleanup, an uninstall. Download completion is a backend event
 * and is wired where it is received (src/index.tsx). Returns the stop function.
 */
export function watchInstalledRomsCollection(): () => void {
  const onDataChanged = (event: WindowEventMap["romm_data_changed"]) => {
    const { type } = event.detail;
    if (type === "rom_adopted" || type === "version_switched" || type === "rom_pruned") {
      requestInstalledRomsCollectionUpdate();
    }
  };
  const onUninstalled = () => requestInstalledRomsCollectionUpdate();
  globalThis.addEventListener("romm_data_changed", onDataChanged);
  globalThis.addEventListener("romm_rom_uninstalled", onUninstalled);
  return () => {
    globalThis.removeEventListener("romm_data_changed", onDataChanged);
    globalThis.removeEventListener("romm_rom_uninstalled", onUninstalled);
    if (installedUpdateTimer !== null) {
      clearTimeout(installedUpdateTimer);
      installedUpdateTimer = null;
    }
  };
}
