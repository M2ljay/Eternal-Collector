# Achievement Journal: Goals, Notes and the Unlock Timeline

The achievement journal is the user's own layer on top of RetroAchievements: achievements pinned as **goals**, free-text
**notes** per game, link-outs to RetroAchievements' achievement and guide pages, and an **unlock timeline** across
games. The user-facing side is in [Achievements: goals, notes and timeline](../user-guide/achievements.md).

## What is stored, and where

Goals and notes are the `RaGameJournal` aggregate (`domain/ra_game_journal.py`), persisted by migration `029` in two
tables ([Database Design](database-design.md#the-aggregate-set)): `ra_game_journals` (title, notes) and
`ra_achievement_goals` (one row per pinned achievement). `SqliteRaGameJournalRepository` saves a journal whole: it
UPSERTs the parent row and replaces the goal rows in the same transaction.

**Keyed by the RetroAchievements game id, not by a ROM.** Every version of a game shares one achievement set, so the
journal is shared by all of them (`roms.ra_id`). And the journal is writing that exists nowhere else: keying it on a
`rom_id` with the usual `ON DELETE CASCADE` would let a deliberate purge of a ROM row
([Removed-game cleanup](removed-game-cleanup.md)) delete it. So `ra_game_journals` has no foreign key onto `roms`; a
journal outlives every ROM that points at its game, and comes back when the game is synced again. A journal with no
notes and no goals is deleted rather than kept empty.

A goal keeps the achievement's title, description and points as they were when pinned, so the cross-game list on the QAM
reads without a network request. An unlock only moves forward: once a goal is unlocked it stays unlocked, and a softcore
unlock can later be upgraded to hardcore, never the other way.

Limits: notes up to 4,000 characters (refused whole, never cut), 100 goals per game.

## Where unlocks come from

A goal is ticked off from whichever of these sees the unlock first:

1. **RomM's progress data** (no Web API key needed). The achievements list (Activity) already reads the game's list and
   the user's earned achievements from RomM (`get_achievements`, `get_achievement_progress`). RomM reports an earned
   achievement by its badge id; the list carries both the badge id and the achievement id, so the list maps one to the
   other (`src/utils/achievementJournal.ts`), shows goals ticked at once, and relays the unlocks the journal has not
   recorded yet with `record_achievement_goal_unlocks`. That is how the QAM list learns about them without the Web API.
2. **The unlock timeline** (Web API). Every timeline fetch ticks off any pinned goal it contains.
3. **Check goals** (Web API). `refresh_achievement_goals` asks `API_GetGameInfoAndUserProgress` for each game with an
   open goal, at most ten games per press, so one press never turns into a burst of requests. A refused key stops the
   whole check; other per-game failures are counted and skipped.

## The RetroAchievements Web API key

The timeline, the goal check and the game guide link use RetroAchievements' Web API
(`https://retroachievements.org/API/`), which needs a Web API key. The key is the one the user copies from their own
RetroAchievements settings page into The Collector's settings (**Settings → The Collector → RetroAchievements Web
API**), together with their RetroAchievements username. It is never an emulator's RetroAchievements login: nothing in
the journal holds a `RetroAchievementsConfigReader`, and the emulator credential rule in the invariant register is
unchanged.

How the key is handled:

- **Stored** in `settings.json` (`ra_web_username`, `ra_web_api_key`) through `SettingsPersister`, the settings owner.
  `AchievementJournalService.save_web_api` validates the shape first (username `[A-Za-z0-9_.-]{2,40}`, key
  `[A-Za-z0-9]{16,64}`); the mask `"••••"` means "keep the stored key". **Verify** (`verify_ra_web_api`) reads the
  user's profile with the candidate key before the settings page saves it.
- **Reported masked.** `get_settings` returns `ra_web_api_key_masked` (`"••••"` or `""`), never the key. The service
  itself only tests the key for presence.
- **Read and sent in one place.** `adapters/retroachievements_web.py` reads the key from settings at request time and
  sends it only as the `y` query parameter of a request to `https://retroachievements.org/API/`. Redirects are refused
  (a redirect would forward the query string, key included, to wherever it points). Every failure becomes a
  `RaWebApiError` whose message never carries the URL, and the original exception is not chained, so a traceback cannot
  leak it either. Nothing logs the key.

Failures map to the canonical failure shape (`domain/ra_web.web_api_failure`): 401/403 `auth_failed`, 404 `not_found`
(unknown username), 429 `rate_limited`, anything else `server_unreachable`. Without a key, the timeline and the goal
check answer `no_web_api_key` and the UI shows one line saying where to add it.

## The unlock timeline

`get_unlock_timeline(days, force)` reads `API_GetAchievementsEarnedBetween` for the last 30, 90 or 365 days and reduces
it (`domain/ra_web.parse_timeline`) to entries with the date (UTC, as RetroAchievements reports it), game, console,
achievement, points and hardcore flag, newest first. An achievement unlocked both ways appears once, as its hardcore
unlock. Badge images point at `media.retroachievements.org`, never at the RomM server. Answers are cached for ten
minutes per window; **Refresh** forces a new read, and saving or removing the key drops the cache. Filtering by game and
console happens in the QAM page over the fetched window.

## Achievements bridge

`window.__eternalCollectorAchievements` (`src/utils/collectorAchievementsBridge.ts`) lets another plugin — Core's Home
Achievements tab — read The Collector's RetroAchievements data, and lets one — Core's in-game menu — open a ROM's
achievements. It is installed and withdrawn with the plugin like the mods bridge (`window.__eternalCollectorMods`):
published frozen on load, announced with the `eternal_collector_achievements_ready` event, and removed on dismount only
if the global is still this bridge. It is read-only and has four methods:

```ts
interface CollectorAchievementsBridge {
  readonly version: number; // 3 (1 had no openRomAchievements, 2 no getLiveUnlocks)
  getRecentUnlocks(limit: number): Promise<RecentUnlocksAnswer>;
  getLiveUnlocks(): Promise<LiveUnlocksAnswer>;
  getClosestToComplete(limit: number): Promise<ClosestToCompleteAnswer>;
  openRomAchievements(appId: number): Promise<OpenRomAchievementsAnswer>;
}
type RecentUnlocksAnswer = { ok: true; items: RecentUnlock[] } | { ok: false; reason: string };
type ClosestToCompleteAnswer = { ok: true; items: CompletionProgress[] } | { ok: false; reason: string };
type OpenRomAchievementsAnswer = { ok: true } | { ok: false; reason: string };
type LiveUnlocksAnswer = { ok: true; showInCore: boolean; items: LiveUnlock[] } | { ok: false; reason: string };
interface RecentUnlock {
  romId: number;
  appId: number | null; // the Steam shortcut appId
  game: string;
  platform: string;
  title: string;
  description: string;
  badgeUrl: string | null;
  unlockedAt: string; // ISO-8601, UTC
  hardcore: boolean;
}
interface LiveUnlock extends RecentUnlock {
  achievementId: number;
  points: number;
  rarity: number | null; // RetroAchievements' own unlock percentage, 0-100, in the unlock's mode
  mastered: boolean; // the newest unlock of a game whose set it finished
}
interface CompletionProgress {
  romId: number;
  appId: number | null;
  game: string;
  platform: string;
  earned: number;
  total: number;
  percent: number; // one decimal, never 0 or 100
}
```

- **Recent unlocks** come from the unlock timeline (`get_recent_ra_unlocks`, so they need the Web API key): the 30-day
  window, and the 365-day window only when 30 days held fewer unlocks than asked for, both through the timeline's
  ten-minute cache (and ticking goals off as any timeline read does). Only unlocks in games the library holds are listed,
  matched by `roms.ra_id` with the version that has a Steam shortcut preferred; an unlock in any other game has no ROM to
  name and is left out. `game` is the ROM's name, `platform` the console's display name (RetroAchievements' console name
  when the cache has none).
- **Live unlocks** (version 3) are for Core's toasts: Core reads them every few seconds while a ROM game runs and shows
  each unlock once. They come from `get_live_ra_unlocks` (Web API key): the last fifteen minutes of
  `API_GetAchievementsEarnedBetween`, library games only as for recent unlocks, newest first. One answer is served
  again for five seconds, so however fast Core asks, RetroAchievements sees at most one timeline request per five
  seconds. A game with an unlock its last read did not see is read once more (`API_GetGameInfoAndUserProgress`, at most
  two games per answer) for RetroAchievements' own unlock percentages (an achievement's awards in the unlock's mode over
  the game's distinct players, `domain/ra_web.parse_game_standing`) and whether the set is now finished: the newest
  unlock of a game finished in its mode carries `mastered` (every achievement in hardcore for a hardcore unlock, every
  achievement in either mode for a softcore one). A failed game read leaves `rarity` `null`. `showInCore` is the
  user's [Show achievements in Core](#show-achievements-in-core) switch: Core shows nothing while it is off, because the
  emulators show their own pop-ups then. `points` is a non-negative integer, `rarity` a number from 0 to 100 or `null`,
  both checked again in the bridge.
- **Closest to complete** comes from the [achievement snapshot](home-console-shelf.md#achievement-snapshot)
  (`get_closest_ra_completions`, RomM's data, no Web API key): every game with a set and progress, one per
  RetroAchievements game, highest percent first, games at 0% and 100% left out (`domain/achievement_highlights.py`). When
  the snapshot is missing or older than an hour, the bridge calls `refresh_console_achievements` first, at most one
  attempt an hour whatever its outcome, then re-reads.
- **Open a ROM's achievements** takes the Steam shortcut appId (the `appId` the two lists carry) and opens that ROM's
  game page with its achievements in view. It checks the appId is one of The Collector's ROM shortcuts by reading the
  game page's own payload (`get_cached_game_detail`, `found`); then it leaves a tab request for that appId
  (`src/utils/romTabRequest.ts`, the `achievements` pane, which lives in **Your stuff**) and navigates to
  `/library/app/<appId>`. The page's first load takes the request instead of opening on Activity, and a page already
  loaded for that appId takes it at once; either way the page then moves to screen two with the focus on that tab. A
  request is taken once, and one nobody takes within 15 seconds is dropped, so it cannot change the tab of a later
  visit. It answers `{ ok: true }` once the navigation is asked for; `not_found` when the appId is not a ROM shortcut
  (nothing is opened); `bad_request`, without a backend call, when the appId is not a positive integer below 2^32.
  It changes nothing but the page shown.
- **Limits** are clamped to 1–50; anything that is not a finite number answers `bad_request` without a backend call.
- **Failures** are `{ ok: false, reason }` with a code and no message: `not_configured` (no Web API key for recent
  unlocks; no snapshot even after a refresh for closest to complete), `bad_request`, `not_found` (the opener only), the
  backend's own code where it is a plain one (`auth_failed`, `rate_limited`, `server_unreachable`, …) else
  `backend_error`, and `bridge_error` when the callable itself rejects or the navigation throws. No wrapper throws. A user whose RomM profile has no RetroAchievements username gets an empty
  list from closest to complete, not `not_configured`: RomM's answer does not tell the two apart.
- **Nothing secret leaves.** The answers carry no key, and failure text is never passed on. A `badgeUrl` is a plain https
  URL on `media.retroachievements.org` (no user info, port, query or fragment), checked in the backend
  (`domain/ra_web.public_badge_url`) and again in the bridge, else `null`.

The opener is a bridge method and not a route of its own: the achievements are part of the ROM's game page (Steam's
`/library/app/:appid`, which The Collector patches), so a separate route would have to draw a second copy of that page
or redirect to it, and Core would still need to know which appIds it may send there. The method checks that, answers in
the bridge's fixed codes, and leaves the page where the user expects it.

Not available, so not invented: recent unlocks keep their version 1 shape (points, ids and rarity are in live unlocks
only); the snapshot has no per-achievement list, so closest-to-complete items carry counts only.

## Show achievements in Core

**Settings > The Collector > Show achievements in Core** (`ra_show_in_core`, on by default) hands RetroAchievements'
pop-ups to Core: Core shows the unlocks from the bridge's [live unlocks](#achievements-bridge) as its own toasts, and The
Collector turns the emulators' own achievement pop-ups and chimes off (`services/ra_popups.py`). Turning it off turns
them back on, and Core stops showing the unlocks.

What is written, by `domain/ra_popups.py` (only these keys; every other line, the order, the line endings and a BOM stay
as they were; a repeated section or key is refused and nothing is written):

| Emulator    | File                                | Keys set to off (on when restored)                                                                                                                                                                                                     |
| ----------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RetroArch   | `retroarch.cfg`                     | `cheevos_visibility_unlock`, `_mastery`, `_lboard_start`, `_lboard_submit`, `_lboard_cancel`, `_lboard_trackers`, `_progress_tracker`, `_account` (all `cheevos_visibility_*`) and `cheevos_unlock_sound_enable`, `"false"` / `"true"` |
| PCSX2       | `inis/PCSX2.ini`                    | `[Achievements] Notifications`, `SoundEffects`                                                                                                                                                                                         |
| DuckStation | `settings.ini`                      | `[Cheevos] Notifications`, `SoundEffects` (DuckStation keeps its RetroAchievements settings in `[Cheevos]`)                                                                                                                            |
| Dolphin     | `User/Config/RetroAchievements.ini` | `[Achievements] ShowAchievementNotifications`, `False` / `True` (the key the Mark V brief names; not checked against Dolphin's source, and harmless if Dolphin does not read it)                                                       |

Tracking, the login and hardcore (`cheevos_enable`, `cheevos_hardcore_mode_enable`, `Enabled`, `ChallengeMode`,
`HardcoreEnabled`, the tokens) are never written. PPSSPP is not covered.

When: for every RetroAchievements emulator the library launches when the switch changes, and for the ROM's emulator at
a session's start (if the emulator is not running yet) and again at its end, once it has exited, so the next launch is
silent even if the emulator rewrote its settings. A write is refused while the emulator's exe is running, and whenever
the running processes cannot be read (outside Windows, where the emulators' baked commands are not `.exe` paths, there
is nothing to write anyway).

How: the backup leg of the destructive-op rule. `adapters/emulator_popups.py` reads the file, copies it to
`<emulator folder>/.romm-backup/ra-popups/<stamp>/` (never over an existing backup), re-reads it and replaces it only if
it still holds what was read. A file already in the wanted state is not written and gets no backup. The file's text,
which may hold the emulator's login, never leaves the adapter: it answers with an outcome word (`written`, `unchanged`,
`missing`, `refused`, `changed`, `failed`) and two paths.

## Links and guides

Each achievement's menu opens its public page (`https://retroachievements.org/achievement/<id>`), where players' tips
live. The Notes view links the game's page and, with the Web API, the guide RetroAchievements lists for the game
(`GuideURL`). A link opens in Steam's browser (`Navigation.NavigateToExternalWeb`) only when it is https on
RetroAchievements' own sites or in the RetroAchievements organisation on GitHub, checked both in the backend
(`domain/ra_web.safe_guide_url`) and before opening (`isRetroAchievementsUrl`). Nothing is fetched or scraped from a
guide site.

## UI

- **Achievements list** (game page, Activity tab): a view bar — **All** (the list; A on a row opens Pin as goal / Remove
  goal / Open guide on RetroAchievements, and pinned rows carry a crimson GOAL chip), **Goals** (done/total, ticked rows
  in green) and **Notes** (edited in a modal with Steam's on-screen keyboard). The journal loads even when RomM is
  offline.
- **QAM main page**: up to three open goals and a button to the **Achievements** page, plus an Achievements entry in the
  navigation buttons. The section reads only the local journal.
- **QAM Achievements page**: every goal (open first), **Check goals on RetroAchievements**, and the unlock timeline with
  Period, Game and Console dropdowns.

All of it uses the Core palette (`src/theme/coreTokens.ts`) and plain `@decky/ui` components (DialogButton, Field,
DropdownItem, showContextMenu, ConfirmModal), so it needs nothing from the Decky 3/4 class-module lookups.

## Credits

The feature set takes ideas from two BSD-3-licensed Decky plugins, CheevoDeck and Achievement Companion. No code was
copied from either.

## Key files

| File                                                    | Role                                                     |
| ------------------------------------------------------- | -------------------------------------------------------- |
| `py_modules/domain/ra_game_journal.py`                  | The `RaGameJournal` aggregate and `AchievementGoal`      |
| `py_modules/domain/ra_web.py`                           | Links, guide allow-list, dates, Web API answer shapes    |
| `py_modules/adapters/retroachievements_web.py`          | The only reader and sender of the Web API key            |
| `py_modules/adapters/repositories/ra_game_journal.py`   | SQLite repository                                        |
| `py_modules/db/migrations/029_add_ra_game_journals.sql` | The two tables                                           |
| `py_modules/services/achievement_journal.py`            | `AchievementJournalService`: callables, caches, settings |
| `src/components/AchievementsTab.tsx`, `achievements/`   | Game-page views, menus, notes modal, QAM goals section   |
| `src/components/AchievementsPage.tsx`                   | QAM goals list and unlock timeline                       |
| `src/components/settings/RaWebApiModal.tsx`             | Username and key entry, verified before saving           |
| `src/utils/achievementJournal.ts`                       | Badge-to-achievement mapping, filters, link-out          |
| `src/utils/collectorAchievementsBridge.ts`              | `window.__eternalCollectorAchievements`                  |
| `py_modules/domain/ra_popups.py`                        | Show achievements in Core: the keys and the text edit    |
| `py_modules/adapters/emulator_popups.py`                | The backed-up write of an emulator's pop-up switches     |
| `py_modules/services/ra_popups.py`                      | `RaPopupsService`: the switch and when to write          |
| `py_modules/domain/achievement_highlights.py`           | Bridge rules: library match, closest-to-complete order   |
