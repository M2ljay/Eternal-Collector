# Plugin Self-Update (Windows fork build)

The Windows fork build updates itself from the fork's own release channel instead of the Decky store. User-facing
behaviour is in [the Windows guide](../user-guide/windows.md#updates); this page is how it is built and the rules it
holds.

## Why a separate channel

Up to `0.33.0-win.42` the fork's builds were versioned `X.Y.Z-win.N` and published nowhere Decky looks. Since `0.34.0`
(the first Eternal release) releases are plain `X.Y.Z`, published as GitHub releases of `M2ljay/Eternal-Collector`
(`Eternal-Collector-<version>.zip` and its `.sha256`, by `.github/workflows/eternal-release.yml`), and **Eternal Core
installs and updates the plugin from them**. The channel on this page is what remains for a Windows install without
Core.

### Under Eternal Core

`adapters/eternal_core.py` (`core_manages_updates`) reads the per-user uninstall key Core's installer writes,
`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Playhub`, and answers true when its `Publisher` is
`Eternal`. `core_bootstrap.py` then wires `PluginUpdateService` with `platform_supported=False, managed_by_core=True`:
`check_plugin_update` answers `supported: false, managed_by: "core"` without reading the channel, the prepare callables
refuse with `unsupported` ("Core installs and updates The Collector."), and no rollback is offered. So the plugin never
installs anything behind Core's back. The install check's repair from a kept release zip is local and stays on.

Every build off Windows answers `supported: false` from all three callables, renders no settings section and never
toasts. Before `0.34.0` the gate was also a `-win.N` version (`is_fork_build`); a plain `X.Y.Z` is now a fork build.

## Release channel

A `release` branch on `M2ljay/Eternal-Collector` (named `M2ljay/Eternal-Romm` before a GitHub rename) holds two files,
read over `raw.githubusercontent.com`:

| File            | Content                                                                            |
| --------------- | ---------------------------------------------------------------------------------- |
| `romm-dock.zip` | The build, in the layout Decky installs (one top folder `romm-dock/`)              |
| `update.json`   | `{"version", "sha256", "size", "notes", "url"}` — `url` is the `romm-dock.zip` URL |

`domain/plugin_release.py` owns the URLs and the validation: `version` must parse as `X.Y.Z` or `X.Y.Z-win.N`, `sha256`
must be 64 lower-case hex digits, `size` a positive integer no larger than 64 MiB, and `url` must equal the channel's
own zip URL under the repository's current or legacy name (`ACCEPTED_ARTIFACT_URLS`) — anything else is
`manifest_invalid` and nothing is fetched. Versions compare as integer tuples `(X, Y, Z,
N)` (a version without `-win.N`
has `N = 0`), so `win.10` is newer than `win.9`; equal, older or unreadable is never an update.

### The repository rename

`raw.githubusercontent.com` still serves the branch under the old name, and builds up to `0.33.0-win.17` read
`update.json` from `M2ljay/Eternal-Romm` and accept only `…/M2ljay/Eternal-Romm/release/romm-dock.zip` as its `url`.
Newer builds read `update.json` from `M2ljay/Eternal-Collector` and accept the zip URL under either name. One
`update.json` serves both, so `make_release.sh` writes `PUBLISHED_ARTIFACT_URL`, which is the legacy URL; it can move to
the new one once no build older than `0.33.0-win.18` is installed. If GitHub stops serving the old name (a new
repository created as `M2ljay/Eternal-Romm` takes it over), the old builds stop seeing updates and need one manual
install.

### Packaging

`scripts/make_release.sh OUT_DIR [NOTES] [RELEASE_CLONE]` builds `Eternal-Collector-<version>.zip`, its `.sha256`
(`<hex>  <zip name>`) and `update.json` (running `pnpm build` unless `SKIP_BUILD=1`); with `RELEASE_CLONE` the zip goes
into the `release` branch as `romm-dock.zip`. The zip's single top folder is `package.json`'s `name`,
`eternal-collector` (`romm-dock` before `0.34.0`). The zip holds `main.py`, `plugin.json`, `package.json`, `LICENSE`, `README.md`, `dist/index.js`,
`bin/rom-launcher`, `bin/rom-launcher.exe`, `bin/rom-launcher.exe.sha256`, every file of `defaults/` except its
`README.md` copied flat into the top folder, `py_modules/` without bytecode caches, and `install-manifest.json` — the
path, size and SHA-256 of every other file in the zip (see [Half-copied installs](#half-copied-installs)); entries are
written in install order (see [Zip order](#zip-order)) and carry a fixed timestamp, so an unchanged tree zips to the
same SHA-256. With `RELEASE_CLONE` the files are copied into a local clone of the `release` branch and `git add`ed.
Publishing is committing and pushing that branch — a deliberate manual step.

## Layers

| Layer   | Module                                                                         | Owns                                                                                              |
| ------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Domain  | `domain/plugin_release.py`                                                     | Channel URLs, version order, `update.json` validation                                             |
| Domain  | `domain/install_manifest.py`                                                   | `install-manifest.json` format, the size and hash verdicts                                        |
| Adapter | `adapters/plugin_release.py` (`PluginReleaseSource`)                           | HTTPS reads with the plugin's `romm-dock/<version>` User-Agent, size-capped                       |
| Adapter | `adapters/plugin_update_files.py` (`PluginUpdateFileStore`)                    | The staging folder: state record, download, snapshot zip, hashing                                 |
| Adapter | `adapters/install_files.py` (`InstallFileScanner`)                             | Stat, list and hash the installed plugin folder (stdlib only)                                     |
| Adapter | `adapters/install_repair_files.py` (`InstallRepairStore`)                      | Read the kept release zip, write restored files into the plugin folder (stdlib only)              |
| Adapter | `adapters/plugin_folder_handles.py` (`PluginFolderHandles`)                    | Handles the backend holds inside its own folder, released before hand-off                         |
| Service | `services/plugin_update.py` (`PluginUpdateService`)                            | `check_plugin_update`, `prepare_plugin_update`, `prepare_plugin_reinstall`, `get_plugin_rollback` |
| Service | `services/install_integrity.py` (`InstallIntegrityService`)                    | `get_install_integrity`, the repair from the kept release zip                                     |
| Wiring  | `core_bootstrap.py`                                                            | Builds the two services above, before and apart from `bootstrap/`                                 |
| UI      | `src/utils/pluginUpdate.ts`, `src/components/settings/PluginUpdateSection.tsx` | The toast, the settings section                                                                   |
| UI      | `src/utils/installHandoff.ts`                                                  | The one hand-off to Decky's installer (`prepare_for_plugin_install` first), the plugin restart    |
| UI      | `src/components/InstallIntegrityNotice.tsx`                                    | The QAM notice and its **Reinstall** / **Restart** button                                         |

Both services are wired by `core_bootstrap.py`, not `bootstrap/`: importing anything in the `bootstrap` package imports
every adapter and service, so one missing module stops all of it, and these two must work in exactly that state.
`main.py` imports `core_bootstrap` before anything else and builds it first in `_main`.

The service is enabled only when `sys.platform == "win32"` and Eternal Core is not installed
([Under Eternal Core](#under-eternal-core)).

## Check

`check_plugin_update(force)` reads `update.json` at most once every 6 hours; the answer and its time are kept in
`<runtime>/plugin-update/state.json`, so a plugin restart does not re-read the channel. `force` (the **Check for
Updates** button) reads it now. The frontend asks once when the plugin loads and again every 6 hours while Steam runs,
and toasts a newer version once per session; a failed check is silent apart from the log.

## Install — Decky Loader's own installer

The plugin cannot replace its own folder safely while it runs. Decky Loader can: its websocket router exposes
`utilities/install_plugin(artifact, name, version, hash, install_type)`, the route its store uses
(`backend/decky_loader/utilities.py`). The loader shows its confirmation prompt, reads the artifact (`file://` paths are
opened directly), refuses it when its SHA-256 differs from `hash`, uninstalls the old folder, extracts the zip into the
plugins folder and reloads the plugin (`PluginBrowser._install`, `backend/decky_loader/browser.py`). `name` must be
`plugin.json`'s (`RomM-Dock`) — see [Plugin name](#plugin-name). The router is reached as `window.DeckyBackend`, which
is not part of `@decky/api`; when it is absent the install buttons are disabled and no toast is shown.

`prepare_plugin_update` runs before that hand-off:

1. Refuse with `game_running` while a game the plugin launched is running: Windows keeps `bin\rom-launcher.exe` locked
   for as long as it runs, and a locked file makes Decky's installer stop halfway (see
   [Half-copied installs](#half-copied-installs)). Checked by executable name in the process table; a table that cannot
   be read does not block.
2. Re-read `update.json` (never a cached answer), and refuse with `up_to_date` unless it is newer.
3. Download `romm-dock.zip` into `<runtime>/plugin-update/download/`, reading at most `size + 1` bytes.
4. Refuse with `size_mismatch` or `hash_mismatch` — and delete the download — unless both match `update.json`.
5. Snapshot the installed plugin folder (without `__pycache__`, `.pyc` and `.log` files) to
   `<runtime>/plugin-update/previous/romm-dock-previous.zip`, recording its version and SHA-256 in `previous.json`. A
   snapshot that cannot be written refuses the update with `backup_failed`.
6. Check for a running game again (the download can take a while), then release every handle the backend holds inside
   its own folder (`PluginFolderHandles.release_all`): today that is the gavel native core,
   `py_modules/native/gavel-x86_64-windows.dll`, which `ctypes` keeps mapped. Each holder reopens on its next use, so
   cancelling Decky's prompt leaves the plugin working.
7. Return `{success: true, version, artifact: "file://<download>", sha256, size, install_type}`.

Only then does the frontend call the installer, with the returned `install_type` (`UPDATE`, 2), through the hand-off
below. Every refusal uses the canonical `{success: false, reason, message}` shape; transport failures are
`server_unreachable`.

### Install hand-off

Every path that hands a build to Decky — update, reinstall and rollback — goes through `requestDeckyInstall` in
`src/utils/installHandoff.ts`, which calls `prepare_for_plugin_install` first and the installer only when it answers
`success: true`. That callable refuses with `game_running` while `rom-launcher.exe` runs and releases the backend's
handles inside its folder (`PluginFolderHandles.release_all`); a holder that will not release is logged and named in
`still_held`, and the install still goes ahead. It works in rescue mode and on every build (with no update half it
answers `{success: true, still_held: []}`). The rollback path had neither check before it went through here.

The backend's other files are outside the folder Decky replaces: the SQLite database (`romm_sync.db`) and the update
staging folder are in the runtime folder, settings in the settings folder, and the plugin log in Decky's log folder.
Nothing the backend keeps open lives in the plugin folder except, on builds up to `0.33.0-win.24`, the gavel core — see
[Half-copied installs](#half-copied-installs).

The file the installer reads is the file that was verified, and the loader checks the same SHA-256 again before
extracting. Handing the loader the `raw.githubusercontent.com` URL instead would download a second time with no size
check, and the loader's store-install path would also post an install count to the Decky store under the upstream
plugin's name.

## Rollback

`get_plugin_rollback` offers the snapshot when it exists, its version is not the running one, and its file still has the
recorded SHA-256. **Roll Back** hands it to the same installer with `install_type` `DOWNGRADE` (3). One snapshot is
kept; each update replaces it with the build being replaced.

A rollback restores the plugin's code only. Settings, the SQLite database and the cover cache live in Decky's settings
and runtime folders and are not touched by either direction. The migration runner (`adapters/sqlite_migrations.py`) only
applies migrations newer than the database's `user_version` and never checks for a schema newer than it knows, so an
older build starts against the newer schema unchecked: rolling back across a release that added a migration is not safe.

## Half-copied installs

On Windows, installing `0.33.0-win.18` over a running `win.15` left a folder in which the top-level files and `bin\`
were new, `py_modules\` was partly old and `services\game_mods.py` was missing, so the plugin failed to import; a second
install, with the plugin no longer running, worked. Decky Loader v3.3.1's installer explains the shape
(`SteamDeckHomebrew/decky-loader`, tag `v3.3.1`, `backend/decky_loader/`):

| Step                                   | What v3.3.1 does                                                                                                                                                                                                                                                      | Where                                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Stop the plugin                        | `uninstall_plugin` calls `PluginWrapper.stop(uninstall=True)` before deleting: `terminate()` (on Windows `multiprocessing` `TerminateProcess`, so the plugin's `_unload` never runs — the SIGTERM handler is Linux-only), then polls `is_alive()` and kills after 5 s | `browser.py` 154-159; `plugin/plugin.py` 147-191; `plugin/sandboxed_plugin.py` 65-67 |
| Delete the old folder                  | `shutil.rmtree(plugin_dir)` with no error handler. Python 3.14 (the bundle's, `.github/workflows/build.yml` 56) walks bottom-up and raises on the first file it cannot delete                                                                                         | `browser.py` 163                                                                     |
| A delete fails                         | `except Exception` logs "was not uninstalled" and **continues**: whatever the walk had not reached yet stays on disk                                                                                                                                                  | `browser.py` 166-168                                                                 |
| Extract                                | `ZipFile.extractall(plugin_path)` over what is left, in zip order (`make_release.sh` writes it sorted)                                                                                                                                                                | `browser.py` 58-64, 277                                                              |
| An extract fails                       | Nothing catches it: a `PermissionError` on a locked file leaves every later entry unwritten, the plugin is not re-imported (296), the file watcher stays disabled (305) and `loader/plugin_download_finish` is never sent                                             | `browser.py` 274-307                                                                 |
| A file left behind by an older version | Stays, unless the delete reached it: a delete that finishes leaves nothing; one that fails leaves the rest                                                                                                                                                            | `browser.py` 163-168                                                                 |

So one locked file is enough: the delete stops at it, the extract stops at it, and everything after it in zip order is
old or missing. In the reported case that fits a lock on `py_modules\native\gavel-x86_64-windows.dll` (`native` sorts
before `services`). Which process held it is not visible from the source: the plugin process itself is terminated and
waited for first, and the `multiprocessing` child of Decky's onefile PyInstaller bundle is the interpreter itself
(PyInstaller 6.22.3 `bootloader/src/pyi_main.c`: a spawned subprocess runs Python directly, it does not fork a second
child). A game running from `bin\rom-launcher.exe` certainly holds one; an antivirus scan or a file manager window can
hold others. If that `win.18` install was made from ZIP, the next section answers the question: the running `win.15`
itself held the DLL (suspected: how that install was made is not recorded).

### Install from ZIP does not stop the plugin

Decky's **Settings → Developer → Install plugin from ZIP** takes a path the table above does not: it never uninstalls.
Its frontend calls `installFromURL("file://…")` (`frontend/src/store.tsx` 125-128), which sends
`utilities/install_plugin(artifact, name=<zip file name without .zip>)` with `version` left at `"dev"` and no hash
(`backend/decky_loader/utilities.py` 123). `_install` decides "already installed" by looking that name up in every
`plugin.json` (`browser.py` 182-187) **before** it reads the real name out of the zip (232-257). No plugin is called
`romm-dock-0.33.0-win.24`, so `isInstalled` is False: the running plugin is not stopped, its folder is not deleted, and
`extractall` writes over it while it runs (277). Only after a successful extract is the old process stopped and the new
one imported (287-296).

The reported `win.24` install (2026-11) fits this exactly. The build that was running loaded
`py_modules\native\gavel-x86_64-windows.dll` with `ctypes` at start (`bootstrap/adapters.py` builds
`GavelNativeAdapter()` eagerly), and Windows will not open a mapped image for writing, so `extractall` raised at that
entry — number 308 of 422 in the sorted zip. Everything before it was written, nothing after it; the install never
reached `loader/plugin_download_finish`, so Decky sat on _Installing_. On a folder last installed as `win.20`, the new
files after that entry are exactly the eight the install check reported missing (all under `services/`, which sorts
after `native/`); every file new since `win.20` that sorts before it — the new `domain/`, `adapters/` and migrations —
was present. Every manual install over a running build did the same, because the DLL is always loaded.

The plugin cannot intercept this install: the request goes from Decky's own UI to its backend, and the plugin learns of
it only when its process is terminated after the extract. So it makes the extract safe instead.

### Zip order

`make_release.sh` writes the zip in install order, because `extractall` writes in zip order and stops at the first
failure:

1. `install-manifest.json` — so a cut-short install is checked against the build that was being installed;
2. `py_modules/` (except `native/`) — the code;
3. `main.py`, after the modules it imports;
4. the other top-level files, `dist/` and the `defaults/` files;
5. `bin/` — `rom-launcher.exe` is locked while a game runs;
6. `py_modules/native/` — mapped by any build up to `0.33.0-win.24` that is still running.

The last two only lose anything when they are actually locked. Installing `win.25` or later by ZIP over a running
`win.24` or earlier still stops at the gavel DLL, but now as the last group: the DLL has not changed since `win.15`, so
the folder is complete and the next start is clean (Decky still has to be restarted, since it never finished).

### What the plugin does about it

The plugin cannot change Decky's installer, so it does these things:

- **Nothing held in the folder**: on Windows the backend loads the gavel core from a copy in its runtime folder
  (`<runtime>/native/gavel-x86_64-windows-<sha256[:16]>.dll`, made by `adapters/gavel_native.copy_out_of_plugin_folder`
  and wired by `bootstrap/adapters.py`), never from `py_modules\native\`. The copy is named after its hash, so a newer
  build never overwrites a copy an older process maps; copies of other builds are removed when nothing holds them. If
  the copy cannot be made the bundled file is loaded in place, with a warning. Linux keeps the bundled path: Decky there
  uninstalls first, and loading from the data folder is unverified on SteamOS. This is what makes an install from ZIP go
  through.
- **Before**: every hand-off refuses while `rom-launcher.exe` runs and releases the backend's own handles inside the
  folder ([Install hand-off](#install-hand-off)).
- **Order**: lock-prone files go last in the zip ([Zip order](#zip-order)).
- **After**: checks its folder against `install-manifest.json` at every start. `InstallIntegrityService` runs the size
  pass in `_main` (stat calls only, before anything else) and the hash pass once, in an executor. `missing` or
  `mismatched` files make the install `incomplete`; `.py` files under `py_modules/` the manifest does not list —
  leftovers of an older build, such as `services/downloads.py` beside the `services/downloads/` package — make it
  `stale_files`, and those beside a package of the same name are listed as `shadowing`. A missing manifest (a
  development install) is `unchecked`; an unreadable one is `incomplete`.
- **Repair**: when files are `missing` or `mismatched` and the self-update still keeps the verified download of the
  running build (`<runtime>/plugin-update/download/romm-dock-<version>.zip`, left there by every update or reinstall),
  the service restores exactly those files from it. The zip counts as the build only when its `install-manifest.json` is
  byte-identical to the installed one, and each file is written (to a temporary name, then renamed over) only when its
  size and SHA-256 are the manifest's. Nothing is deleted; a file that cannot be written stays in the report.
- **Leftovers**: the same pass moves a leftover module that sits beside a package of the same name — `services/game_mods.py`
  beside `services/game_mods/`, as an update over an older build leaves it — out of the plugin folder into
  `<runtime>/plugin-update/leftovers/<version>/` (`InstallRepairStore.set_aside`; an earlier copy there is kept, the new
  one takes a numbered name). Only when the manifest lists files of that package, which proves the package is the
  build's and the module an older build's; a leftover shadowing nothing stays and keeps `stale_files`, because a
  manifest that lists less than the folder holds must never empty it. It is moved, not deleted (the backup leg of the
  destructive-op rule), and the report names it (`set_aside`). `main.py` runs a size pass with repair (`core_bootstrap.check_install_before_import`) **before** it
  imports the rest of the plugin, so a folder missing modules heals and imports on the same start; what the later hash
  pass repairs sets `restart_needed`, and the QAM offers **Restart The Collector** (Decky's `loader/reload_plugin`,
  `loader.py` 101 and 235). No other copy is looked for: Decky v3.3.1 keeps no zip on disk (a store or URL install is
  read into memory, `browser.py` 198-212), and the zip a user picked for an install from ZIP could be anywhere, so the
  plugin does not search the user's folders for it.
- **Rescue mode**: `main.py` imports `core_bootstrap` first and the rest of the plugin inside a `try`. If that fails,
  `FULL_IMPORT_ERROR` holds the traceback, the `Plugin` class still defines (its gate decorators fall back to
  pass-throughs), and `_main` builds only the core: `get_install_integrity` answers `incomplete` with the import error
  attached, and `check_plugin_update` / `prepare_plugin_reinstall` work. Every other callable fails, as it would if
  `_main` had failed.

The QAM shows `InstallIntegrityNotice` above every page for `incomplete` ("Reinstall The Collector — the last install
was cut short."), for `stale_files` (only what is left after the set-aside above, counted, with the running build
named: "2 files from an older version are still in The Collector's folder…; reinstall win.39 to remove them"), and
after a repair that needs a restart. The notice is a square gunmetal box in Core's palette, a crimson edge only for
`incomplete`. Its **Reinstall** button calls
`prepare_plugin_reinstall`, which is `prepare_plugin_update` with two differences: the published build may be the
running version (Decky's `REINSTALL`, 1) as well as a newer one (`UPDATE`), and the installed folder is **not**
snapshotted — a broken copy must not replace the rollback build. An older published build is refused with
`channel_older`, whose message names the zip to install again from Decky's Developer menu (a test build installed from a
zip is never on the channel). Decky's reinstall deletes the folder first, which also removes stale files, so the plugin
never deletes files from its own folder itself; it only moves shadowing leftovers out (above).

The modules the core imports at module level (`core_bootstrap.py`, `domain/install_manifest.py`,
`adapters/install_files.py`, `adapters/install_repair_files.py`, `services/install_integrity.py`) import the standard
library and each other only. The update half is imported inside `build_core` and degrades to `None` when it cannot load.
`tests/test_core_bootstrap.py` checks those imports by AST; `tests/test_plugin_rescue_mode.py` deletes
`services/game_mods/service.py` from a copy of the plugin and checks the notice's answer, and deletes three `services/` modules
beside a kept zip and checks that the full import then succeeds; `tests/runtime/test_frozen_runtime.py` imports all of
it against Decky's frozen standard library.

## What an update does not keep

Decky deletes the installed folder before extracting the new one, so anything the plugin wrote inside its own folder is
lost: on Windows that is `bin\rom-launcher.log`. Nothing else is written there.

## Plugin name

Since `0.34.0` the plugin is **The Collector** to Decky Loader too (`plugin.json` `name`, `PLUGIN_NAME`), and its
install folder is `eternal-collector`: Core installs it as a new plugin, so neither change has to go through Decky's
update path. [Moving to eternal-collector](#moving-to-eternal-collector) is how the old folder's state follows. Up to
`0.33.0-win.42` it was still `RomM-Dock` to Decky, separate from the shown name on purpose, read from Decky Loader
v3.3.1 (`SteamDeckHomebrew/decky-loader`, tag `v3.3.1`):

| What                                                    | Keyed by                                          | Where (v3.3.1)                                                    |
| ------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------- |
| Install folder (`plugins/romm-dock`)                    | the zip's top folder                              | `browser.py` `_unzip_to_plugin_dir` → `ZipFile.extractall`        |
| Settings, runtime and log folders, `DECKY_PLUGIN_DIR`   | the install folder's name                         | `plugin/sandboxed_plugin.py` (`DECKY_PLUGIN_SETTINGS_DIR` et al.) |
| Update vs new install, which folder is uninstalled      | `plugin.json` `name`                              | `browser.py` `find_plugin_folder`, `_install`, `uninstall_plugin` |
| Callable routing, plugin order, hidden/disabled lists   | `plugin.json` `name`                              | `loader.py` `self.plugins[plugin.name]`, `browser.py`             |
| Name in the QAM plugin list and Decky's plugin settings | `plugin.json` `name`                              | `frontend/src/plugin-loader.tsx` overwrites `definePlugin`'s name |
| QAM header while the plugin is open                     | the plugin's `titleView`, else `plugin.json` name | `frontend/src/components/TitleView.tsx`                           |
| Toasts                                                  | the title the plugin passes                       | `src/utils/toast.ts` `PLUGIN_DISPLAY_NAME`                        |

Through the self-update channel the install folder could not change: every shortcut's exe is
`<DECKY_PLUGIN_DIR>\bin\rom-launcher.exe` (`domain/shortcut_data.py`), and the settings (RomM connection included),
database and save-sync state live in folders named after it. So up to `0.33.0-win.42` the zip's top folder stayed
`romm-dock/`. The move to `eternal-collector` is a fresh install by Core plus the one-time copy and the in-place
launcher move described in [Moving to eternal-collector](#moving-to-eternal-collector).

`plugin.json` `name` is what the Decky plugin list shows, so up to `0.33.0-win.42` the list said `RomM-Dock`. Changing
it is a rename inside Decky, and v3.3.1's installer cannot carry one through an update: `_install(name)` looks the
installed folder up by `name` both before uninstalling and after extracting. Passed the old name, it uninstalls and
extracts correctly, then fails its `assert plugin_folder is not None` and leaves the plugin unloaded until Decky
restarts. Passed the new name, it finds nothing to uninstall, extracts over the running plugin's folder and starts a
second instance beside the old one on the same database. So the rename stays out of the self-update channel: `0.34.0`
and later are not for the `release` branch while `romm-dock` builds read it; those installs move by installing The
Collector from Core (a new plugin folder) and removing RomM-Dock, and Decky's plugin order, hidden and disabled entries
for `RomM-Dock` do not carry over.

## Moving to eternal-collector

The old folders are copied once by `py_modules/legacy_migration.py`, which `main.py` runs right after importing the core
and before the install check, so nothing has written into the new folders yet. Standard library only; it never raises.

- Sources: the sibling `romm-dock` (else `The Collector`, else `RomM-Dock`) folder of each of the settings, data and log
  folders. Copy only: a file that exists in the new folder is never overwritten; settings and data are copied only into
  a folder that is still empty (logs merge file by file); each file goes to a temporary name and is renamed into place.
- SQLite files (recognised by their header) are copied with the online backup API (read-only first), never as bytes,
  and their `-wal`/`-shm`/`-journal` companions are skipped. In the copy, every text value that starts with the old
  settings, data or plugin folder is pointed at the new one (`rewrite_paths`; e.g. `roms.cover_path`), except columns
  named `*launch_options*`: `applied_launch_options` must keep recording what Steam holds, or the delta-skip would
  hide a needed re-apply. The old database is never written.
- Skipped: `data/romm-dock/plugin-update` (the old channel's downloads, snapshot and leftovers) and `data/romm-dock/native`
  (the private copy of the gavel library, made again at start).
- The marker `settings/eternal-collector/.eternal-collector-migration.json` holds `status` `done` / `none` / `partial`
  (with the kinds done, started and failed); `partial` retries only the unfinished kinds on the next start.

Steam keeps each shortcut's exe and start dir, both under `plugins/romm-dock/bin`. `get_launcher_location` answers this
build's launcher (quoted on Windows) and the old plugin folders; after startup reconciliation
`src/utils/launcherRehome.ts` sets `SetShortcutExe` / `SetShortcutStartDir` on every **bound** shortcut (in
`get_app_id_rom_id_map`) whose exe lies under an old folder — the in-place writes the sync's update path already makes —
so ownership (the exe suffix), the appId binding, artwork and collections are unchanged. Launch options are not
touched. The SGDB icons are files in Steam's own grid folder and need nothing.
