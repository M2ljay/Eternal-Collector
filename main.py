import asyncio
import importlib.util
import os
import sys
import traceback
from dataclasses import asdict
from typing import Any, cast

plugin_dir = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(plugin_dir, "py_modules"))
sys.path.insert(0, plugin_dir)

# Decky's Windows build is a PyInstaller bundle (Python 3.14) that leaves out
# pure-Python standard modules this plugin imports: tomllib is absent from the
# bundle's PYZ and base_library.zip as shipped (the bundled module list is pinned
# in tests/runtime/decky_frozen_stdlib.txt). Verbatim CPython copies ship in
# _vendor/stdlib_compat; the folder is APPENDED, and only when one is missing,
# so any module the runtime does provide still wins.
if any(importlib.util.find_spec(name) is None for name in ("tomllib", "glob")):
    sys.path.append(os.path.join(plugin_dir, "py_modules", "_vendor", "stdlib_compat"))

import decky

# The install check and the self-update channel are imported first and on their
# own: a half-copied install (Decky Loader's installer can leave one, see
# docs/architecture/plugin-self-update.md) fails the full import below, and these
# two must still load to tell the user and to offer the reinstall.
try:
    from core_bootstrap import build_core, check_install_before_import
except Exception:
    CORE_IMPORT_ERROR: str | None = traceback.format_exc()
else:
    CORE_IMPORT_ERROR = None

# First start in the eternal-collector folder (0.34.0): copy the old romm-dock
# settings, data and logs once (copy only, never overwriting), before the install
# check below or anything else writes into the new folders. Standard library only
# (py_modules/legacy_migration.py), guarded like the core so it can never stop
# the plugin from loading.
LEGACY_MIGRATION: dict[str, Any] = {"status": "error"}
try:
    import legacy_migration

    LEGACY_MIGRATION = legacy_migration.migrate_legacy_folders(
        decky.DECKY_PLUGIN_SETTINGS_DIR,
        decky.DECKY_PLUGIN_RUNTIME_DIR,
        decky.DECKY_PLUGIN_LOG_DIR,
        log=decky.logger.info,
        plugin_dir=decky.DECKY_PLUGIN_DIR,
    )
except Exception:
    decky.logger.exception("Copy of the old romm-dock folders failed")

# Runs before the full import below so that files restored from the kept
# release zip are the ones that import (a restart is needed otherwise).
PRE_IMPORT_CHECK: Any = None
if CORE_IMPORT_ERROR is None:
    try:
        PRE_IMPORT_CHECK = check_install_before_import(
            logger=decky.logger,
            plugin_dir=decky.DECKY_PLUGIN_DIR,
            runtime_dir=decky.DECKY_PLUGIN_RUNTIME_DIR,
        )
    except Exception:
        decky.logger.exception("Install check: the pass before import failed")

try:
    from bootstrap import (
        RuntimeBundle,
        WiringConfig,
        bootstrap,
        wire_services,
    )

    from lib.migration_gate import migration_blocked
    from lib.prune_gate import (
        acquire_prune_conflict_lease,
        prune_active_blocked,
        prune_exclusive_start,
        release_orphaned_frontend_leases,
        retain_prune_conflict,
    )
    from lib.prune_gate import (
        release_prune_conflict_lease as release_prune_gate_lease,
    )
    from lib.prune_gate import (
        renew_prune_conflict_lease as renew_prune_gate_lease,
    )
    from lib.sync_gate import sync_active_blocked
except Exception:
    FULL_IMPORT_ERROR: str | None = traceback.format_exc()

    # Rescue mode: the class body below must still define, so the install-check
    # callables exist. Every other callable fails at call time, as it would if
    # _main had failed.
    def _unguarded(fn):
        return fn

    migration_blocked = prune_active_blocked = prune_exclusive_start = sync_active_blocked = _unguarded
else:
    FULL_IMPORT_ERROR = None


def _launcher_location(plugin_dir: str) -> dict[str, Any]:
    """``get_launcher_location``'s answer for *plugin_dir* (path arithmetic only)."""
    from domain.shortcut_data import ROM_LAUNCHER_NAME

    plugin_dir = os.path.abspath(plugin_dir)
    exe = os.path.join(plugin_dir, "bin", ROM_LAUNCHER_NAME)
    parent = os.path.dirname(plugin_dir)
    try:
        legacy_names: tuple[str, ...] = legacy_migration.LEGACY_FOLDER_NAMES
    except NameError:
        legacy_names = ()
    legacy = [
        os.path.join(parent, name)
        for name in legacy_names
        if os.path.normcase(os.path.join(parent, name)) != os.path.normcase(plugin_dir)
    ]
    return {
        "success": True,
        "launcher_exe": f'"{exe}"' if sys.platform == "win32" else exe,
        "start_dir": os.path.join(plugin_dir, "bin"),
        "legacy_plugin_dirs": legacy,
        "migration": {"status": LEGACY_MIGRATION.get("status", "error")},
    }


class Plugin:
    settings: dict[str, Any]
    loop: asyncio.AbstractEventLoop

    # Test-only attribute slots — production ``Plugin`` does not read
    # these after ``_main`` (the wired services own them), but the
    # test suite constructs ``Plugin()`` bare and pokes the same handles
    # the production wiring would set. Annotated as ``Any`` because
    # tests pass real adapters, ``MagicMock``s, or fakes interchangeably.
    # Annotations alone do not create the attribute, so bare access still
    # raises ``AttributeError`` (the ``TestPersistenceAttributeIsLoud``
    # regression remains green).
    _persistence: Any
    _settings_persister: Any
    _http_adapter: Any
    _romm_api: Any
    _steam_config: Any
    _retrodeck_paths: Any

    # Strong refs to the fire-and-forget play-session flush tasks. ``create_task``
    # alone is not enough — without a strong ref the loop is free to GC the task
    # before it completes. ``add_done_callback`` prunes finished entries and
    # ``_unload`` cancels any still in-flight (mirrors SessionLifecycleService).
    # Lazily created on first schedule so a bare ``Plugin()`` (test/harness that
    # skips ``_main``) still tracks tasks.
    _playtime_flush_tasks: set[asyncio.Task[None]]

    _MIN_REQUIRED_VERSION = (4, 9, 0)

    # Built first in ``_main`` by ``core_bootstrap``; ``None`` on a bare
    # ``Plugin()`` and when that root (or its update half) failed to import.
    _core: Any = None
    _plugin_update_service: Any = None

    # -- logging ---------------------------------------------------------------
    #
    # ``_debug_logger`` is wired by ``_main()`` to the
    # ``SettingsAwareDebugLogger`` adapter built in ``bootstrap``. The
    # class-level default is a no-op so a bare ``Plugin()`` (used in test
    # fixtures that don't reach ``_main``) does not raise on
    # ``_log_debug`` — production always replaces it before any service
    # consumes the callback.
    _debug_logger = staticmethod(lambda _msg: None)

    # The admission gate lives in ``lib`` and resolves its logger off the owner
    # so it stays runtime-dependency-free. ``None`` keeps a bare ``Plugin()``
    # silent; ``_main`` wires the real logger before any callable can run.
    _prune_gate_logger = None

    def _log_debug(self, msg):
        """Forward a debug message through the wired ``DebugLogger`` adapter.

        Thin compatibility shim: production wiring sets ``_debug_logger``
        from bootstrap; tests construct ``Plugin`` bare and may patch in
        their own logger. The actual filtering logic lives in
        :class:`adapters.debug_logger.SettingsAwareDebugLogger`.
        """
        self._debug_logger(msg)

    async def _emit_with_prune_continuation(self, event, /, *args):
        """Attach a prune lease to events whose Steam writes outlive backend work."""
        payload = cast("dict[str, Any]", args[0]) if args and isinstance(args[0], dict) else None
        needs_lease = payload is not None and (
            event == "sync_complete"
            or (event == "sync_stale" and bool(payload.get("remove")))
            or (event == "prune_complete" and payload.get("final") is not False and payload.get("publication_required"))
            or (event == "download_complete" and payload.get("app_id") is not None)
            or (event == "migration_relaunch_options" and bool(payload.get("items")))
        )
        lease_token = None
        if needs_lease and payload is not None:
            payload = dict(payload)
            lease_token = await acquire_prune_conflict_lease(self, event)
            payload["prune_lease_token"] = lease_token
            args = (payload, *args[1:])
        try:
            await decky.emit(event, *args)
        except BaseException:
            if lease_token is not None:
                await release_prune_gate_lease(self, lease_token)
            raise

    async def _main(self):  # Decky lifecycle — must be async
        self.loop = asyncio.get_event_loop()

        # ── 0. Install check + self-update (import-safe core) ──────────────
        self._core = None
        self._plugin_update_service = None
        if CORE_IMPORT_ERROR is None:
            self._core = build_core(
                loop=self.loop,
                logger=decky.logger,
                log_debug=self._log_debug,
                plugin_dir=decky.DECKY_PLUGIN_DIR,
                runtime_dir=decky.DECKY_PLUGIN_RUNTIME_DIR,
                pre_import_check=PRE_IMPORT_CHECK,
            )
            self._plugin_update_service = self._core.plugin_update
            self._core.install_integrity.start_hash_check()
        else:
            decky.logger.error(f"The install check could not load:\n{CORE_IMPORT_ERROR}")
        if FULL_IMPORT_ERROR is not None:
            decky.logger.error(
                f"The Collector's modules failed to import; only the install check is running:\n{FULL_IMPORT_ERROR}"
            )
            if self._core is not None:
                self._core.install_integrity.record_import_failure(FULL_IMPORT_ERROR.strip().splitlines()[-1])
            return

        # ── 1. Wire adapters ────────────────────────────────────────────────
        # Bootstrap loads + migrates settings as part of adapter construction
        # so RommHttpAdapter binds the live, migrated dict in one pass.
        result = bootstrap(
            settings_dir=decky.DECKY_PLUGIN_SETTINGS_DIR,
            runtime_dir=decky.DECKY_PLUGIN_RUNTIME_DIR,
            plugin_dir=decky.DECKY_PLUGIN_DIR,
            user_home=decky.DECKY_USER_HOME,
            logger=decky.logger,
            folder_handles=self._core.folder_handles if self._core is not None else None,
        )
        self.settings = result.stores.settings
        self._debug_logger = result.handles.debug_logger
        self._prune_gate_logger = decky.logger
        # Persistence adapter — held directly for the disk-touching callable
        # paths that read/write settings without routing through a service.
        self._persistence = result.handles.persistence
        # RetroDECK path resolver — held directly so the get_retrodeck_status
        # callable can read the resolution health without routing through a
        # service (it's a pure adapter read, no orchestration).
        self._retrodeck_paths = result.callbacks.retrodeck_paths

        # ── 4. Wire services ────────────────────────────────────────────────
        services = wire_services(
            WiringConfig(
                adapters=result.adapters,
                stores=result.stores,
                runtime=RuntimeBundle(
                    loop=self.loop,
                    logger=decky.logger,
                    plugin_dir=decky.DECKY_PLUGIN_DIR,
                    runtime_dir=decky.DECKY_PLUGIN_RUNTIME_DIR,
                    emit=self._emit_with_prune_continuation,
                    clock=result.runtime_adapters.clock,
                    uuid_gen=result.runtime_adapters.uuid_gen,
                    sleeper=result.runtime_adapters.sleeper,
                    hostname_provider=result.runtime_adapters.hostname_provider,
                    machine_id_provider=result.runtime_adapters.machine_id_provider,
                ),
                callbacks=result.callbacks,
                min_required_version=self._MIN_REQUIRED_VERSION,
            )
        )
        self._save_sync_service = services["save_sync_service"]
        self._playtime_service = services["playtime_service"]
        self._sync_service = services["sync_service"]
        self._download_service = services["download_service"]
        self._rom_adoption_service = services["rom_adoption_service"]
        self._rom_removal_service = services["rom_removal_service"]
        self._firmware_service = services["firmware_service"]
        self._sgdb_service = services["sgdb_service"]
        self._case_art_service = services["case_art_service"]
        self._metadata_service = services["metadata_service"]
        self._achievements_service = services["achievements_service"]
        self._migration_service = services["migration_service"]
        self._game_detail_service = services["game_detail_service"]
        self._console_shelf_service = services["console_shelf_service"]
        self._steam_collection_service = services["steam_collection_service"]
        self._achievement_journal_service = services["achievement_journal_service"]
        self._artwork_service = services["artwork_service"]
        self._shortcut_removal_service = services["shortcut_removal_service"]
        self._settings_service = services["settings_service"]
        self._core_service = services["core_service"]
        self._disc_service = services["disc_service"]
        self._windows_game_service = services["windows_game_service"]
        self._game_mods_service = services["game_mods_service"]
        self._version_switch_service = services["version_switch_service"]
        self._prune_service = services["prune_service"]
        self._connection_service = services["connection_service"]
        self._startup_healing_service = services["startup_healing_service"]
        self._launch_gate_service = services["launch_gate_service"]
        self._session_lifecycle_service = services["session_lifecycle_service"]
        self._savestate_service = services["savestate_service"]
        self._game_process_service = services["game_process_service"]
        self._relaunch_options_resolver = services["relaunch_options_resolver"]
        self._launcher_backend_service = services["launcher_backend_service"]
        self._retroachievements_check_service = services["retroachievements_check_service"]
        self._ra_popups_service = services["ra_popups_service"]
        self._now_playing_service = services["now_playing_service"]
        # Before the first await below: a publish from the reloading frontend
        # can only arrive once _main yields, and must not be wiped by this.
        self._now_playing_service.reset()

        # ── 4b. Legacy credential migration ─────────────────────────────────
        # Upgrade a stored-password install to a Client API Token. The
        # method swallows every failure (plugin stays inert, no Basic-auth
        # fallback), so a mint failure here never blocks startup.
        await self._connection_service.migrate_legacy_credentials()

        # ── 5. Startup healing ──────────────────────────────────────────────
        # Detect retrodeck path changes BEFORE pruning so the prune can skip
        # entries living under a pending migration's previous home.
        self._migration_service.detect_retrodeck_path_change()
        self._startup_healing_service.prune_stale_installed_roms()
        self._startup_healing_service.reconcile_orphaned_sync_runs()
        # No save-sync orphan prune: roms rows are permanent identity anchors
        # and saves/playtime survive a ROM leaving RomM (ADR-0007).
        self._sgdb_service.prune_orphaned_artwork_cache()
        self._artwork_service.prune_orphaned_staging_artwork()
        self._artwork_service.prune_orphaned_cover_cache()
        self._download_service.cleanup_leftover_tmp_files()

        # ── 6. Background tasks ─────────────────────────────────────────────
        self._migration_service.detect_save_sort_change()
        decky.logger.info("The Collector plugin loaded")

    async def _unload(self):  # Decky lifecycle — must be async
        if FULL_IMPORT_ERROR is not None or not hasattr(self, "_sync_service"):
            return
        self._sync_service.shutdown()
        await self._prune_service.shutdown()
        await self._download_service.shutdown()
        await self._migration_service.shutdown()
        await self._session_lifecycle_service.shutdown()
        await self._cancel_playtime_flush_tasks()
        decky.logger.info("The Collector plugin unloaded")

    async def _cancel_playtime_flush_tasks(self):
        """Cancel and await any in-flight play-session flush tasks on unload.

        Mirrors ``SessionLifecycleService.shutdown`` so a detached flush
        coroutine does not leak across the plugin-unload boundary. No-op when
        none are pending (or the set was never created).
        """
        tasks = getattr(self, "_playtime_flush_tasks", None)
        if not tasks:
            return
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    # ── Callables ──────────────────────────────────────────────────────
    # All methods below are exposed to the frontend via Decky's callable()
    # framework, which requires `async def` even when no `await` is used.
    # S7503 warnings are suppressed in sonar-project.properties (fp1).

    @prune_active_blocked
    async def test_connection(self):
        return await self._connection_service.test_connection()

    @prune_active_blocked
    async def connect_with_credentials(self, romm_url, username, password, allow_insecure_ssl=None):
        return await self._connection_service.establish_token(romm_url, username, password, allow_insecure_ssl)

    @prune_active_blocked
    async def connect_with_token(self, romm_url, token, allow_insecure_ssl=None):
        return await self._connection_service.establish_user_token(romm_url, token, allow_insecure_ssl)

    @prune_active_blocked
    async def connect_with_pairing_code(self, romm_url, code, allow_insecure_ssl=None):
        return await self._connection_service.establish_paired_token(romm_url, code, allow_insecure_ssl)

    @prune_active_blocked
    async def sign_out(self):
        return self._connection_service.sign_out()

    @prune_active_blocked
    async def save_server_url(self, romm_url, allow_insecure_ssl=None):
        return self._settings_service.save_server_url(romm_url, allow_insecure_ssl)

    async def frontend_log(self, level, message):
        self._settings_service.frontend_log(level, message)

    async def debug_log(self, message):
        self._settings_service.frontend_log("debug", message)

    async def save_log_level(self, level):
        return self._settings_service.save_log_level(level)

    async def save_steam_input_setting(self, mode):
        return self._settings_service.save_steam_input_setting(mode)

    async def save_preferred_region(self, region):
        return self._settings_service.save_preferred_region(region)

    async def get_known_regions(self):
        return self._settings_service.get_known_regions()

    @prune_active_blocked
    async def apply_steam_input_setting(self):
        return self._settings_service.apply_steam_input_setting()

    async def fix_retroarch_input_driver(self):
        return self._settings_service.fix_retroarch_input_driver()

    async def get_settings(self):
        return self._settings_service.get_settings()

    # ── Plugin self-update (Windows fork builds) ──────────────────────

    async def check_plugin_update(self, force=False):
        service = self._plugin_update_service
        if service is None:
            return {"success": True, "supported": False, "current": "", "update_available": False}
        return await service.check_for_update(bool(force))

    async def prepare_plugin_update(self):
        service = self._plugin_update_service
        if service is None:
            return _update_unavailable()
        return await service.prepare_update()

    async def prepare_plugin_reinstall(self):
        service = self._plugin_update_service
        if service is None:
            return _update_unavailable()
        return await service.prepare_reinstall()

    async def prepare_for_plugin_install(self):
        """Called by the frontend right before every hand-off to Decky's installer (works in rescue mode)."""
        service = self._plugin_update_service
        if service is None:
            return {"success": True, "still_held": []}
        return await service.prepare_for_install()

    async def get_plugin_rollback(self):
        service = self._plugin_update_service
        if service is None:
            return {"success": True, "available": False}
        return await service.get_rollback()

    async def get_install_integrity(self):
        """Whether the installed folder matches the build's install manifest (works in rescue mode)."""
        core = getattr(self, "_core", None)
        if core is None:
            return {
                "success": False,
                "reason": "check_unavailable",
                "message": "The install check itself could not load; reinstall The Collector from Decky.",
            }
        return await core.install_integrity.get_report()

    async def get_launcher_location(self):
        """Where this build's ``bin`` launcher lives, and the old plugin folders whose launcher Steam may still run.

        The frontend moves bound shortcuts whose exe is under one of
        ``legacy_plugin_dirs`` to ``launcher_exe`` / ``start_dir`` (in place:
        ``SetShortcutExe`` / ``SetShortcutStartDir`` keep the appId), so they keep
        working once the old ``romm-dock`` plugin folder is removed. ``migration``
        is the one-time folder copy's summary (``status`` only). Works in rescue mode.
        """
        return _launcher_location(decky.DECKY_PLUGIN_DIR)

    async def get_retrodeck_status(self):
        """Report RetroDECK path-resolution health for the frontend banner.

        Discriminated-status union (Callable response shapes carve-out):
        ``status`` carries one of ``ok`` / ``absent`` / ``unreadable`` /
        ``root_missing``. The frontend owns the human-readable copy; the
        backend returns the discriminant plus the probed paths.
        """
        return {
            "status": self._retrodeck_paths.config_health().value,
            "config_path": self._retrodeck_paths.config_path(),
            "resolved_home": self._retrodeck_paths.retrodeck_home(),
        }

    async def get_whitelist_settings(self):
        return self._settings_service.get_whitelist_settings()

    async def update_whitelist_settings(self, disabled_defaults, custom_names):
        return self._settings_service.update_whitelist_settings(disabled_defaults, custom_names)

    async def get_cached_game_detail(self, app_id):
        """Return the game page's whole payload, assembled off the loop thread.

        Network-free but not free: a read UoW, a firmware-cache read, and for an
        uninstalled ROM a ``stat`` and a directory listing on storage that may
        have to wake up. Every game page opens this, so it goes to a worker —
        which is also where a `SqliteUnitOfWork` connection is meant to live
        (ADR-0004).
        """
        return await self.loop.run_in_executor(None, self._game_detail_service.get_cached_game_detail, app_id)

    @migration_blocked
    @prune_active_blocked
    async def set_system_core(self, platform_slug, core_label):
        result = await self._core_service.set_system_core(platform_slug, core_label)
        if result.get("success") and result.get("rebake_items"):
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "system_core")
        return result

    @migration_blocked
    @prune_active_blocked
    async def set_game_core(self, rom_id, label):
        result = await self._core_service.set_game_core(rom_id, label)
        if result.get("success") and result.get("launch_options") is not None and result.get("app_id") is not None:
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "game_core")
        return result

    @migration_blocked
    @prune_active_blocked
    async def clear_game_core(self, rom_id):
        result = await self._core_service.clear_game_core(rom_id)
        if result.get("success") and result.get("launch_options") is not None and result.get("app_id") is not None:
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "game_core")
        return result

    async def get_platform_core_info(self, rom_id):
        return await self._core_service.get_platform_core_info(rom_id)

    # ── Launcher backend delegation to LauncherBackendService (issue #918) ──

    async def get_launcher_backends(self):
        """List every registered launcher backend with its detected installations."""
        return self._launcher_backend_service.list_backends()

    @migration_blocked
    @prune_active_blocked
    async def set_launcher_backend(self, backend_id, installation_id):
        """Switch the active launcher backend and fan out the shortcut re-bake.

        Mirrors ``set_system_core``: on success every installed+bound ROM's
        ``launch_options`` is re-baked for the newly-selected backend and
        returned as ``rebake_items`` for the frontend to confirm-set on each
        live shortcut (the same ``SetAppLaunchOptions``-confirm mechanism —
        ADR-0009 — never a shortcut delete/recreate), guarded by the same
        prune-conflict lease a bulk re-bake needs.
        """
        result = self._launcher_backend_service.set_active_backend(backend_id, installation_id)
        if result.get("success") and result.get("rebake_items"):
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "launcher_backend")
        return result

    # ── Disc picker delegation to DiscService ──────────────

    async def get_disc_selection(self, rom_id):
        return await self._disc_service.get_disc_selection(rom_id)

    @migration_blocked
    @prune_active_blocked
    async def select_disc(self, rom_id, filename):
        result = await self._disc_service.select_disc(rom_id, filename)
        if result.get("success") and result.get("launch_options") is not None:
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "disc_selection")
        return result

    # ── Windows exe picker delegation to WindowsGameService ──────────────

    async def get_windows_executables(self, rom_id):
        return await self._windows_game_service.get_windows_executables(rom_id)

    @migration_blocked
    @prune_active_blocked
    async def select_executable(self, rom_id, filename):
        result = await self._windows_game_service.select_executable(rom_id, filename)
        if result.get("success") and result.get("launch_options") is not None:
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "executable_selection")
        return result

    # ── Mods panel delegation to GameModsService ──────────────

    async def get_game_mods(self, rom_id):
        return await self._game_mods_service.get_game_mods(rom_id)

    async def list_mod_sources(self, rom_id, target_id):
        return await self._game_mods_service.list_mod_sources(rom_id, target_id)

    async def preview_mod_install(self, rom_id, target_id, source_name):
        return await self._game_mods_service.preview_mod_install(rom_id, target_id, source_name)

    @migration_blocked
    @prune_active_blocked
    async def install_mod(self, rom_id, target_id, source_name, fingerprint):
        return await self._game_mods_service.install_mod(rom_id, target_id, source_name, fingerprint)

    @migration_blocked
    @prune_active_blocked
    async def remove_mod(self, rom_id, target_id, name):
        return await self._game_mods_service.remove_mod(rom_id, target_id, name)

    @migration_blocked
    @prune_active_blocked
    async def enable_mod_setting(self, rom_id, target_id):
        return await self._game_mods_service.enable_mod_setting(rom_id, target_id)

    async def open_mod_folder(self, rom_id, target_id):
        return await self._game_mods_service.open_mod_folder(rom_id, target_id)

    async def list_mod_builtins(self, rom_id, target_id):
        return await self._game_mods_service.list_mod_builtins(rom_id, target_id)

    @migration_blocked
    @prune_active_blocked
    async def set_mod_builtin(self, rom_id, target_id, entry_id, enabled):
        return await self._game_mods_service.set_mod_builtin(rom_id, target_id, entry_id, enabled)

    # ── Version picker delegation to VersionSwitchService ──────────────

    async def get_version_list(self, app_id):
        return await self._version_switch_service.get_version_list(app_id)

    @migration_blocked
    @prune_active_blocked
    async def switch_version(self, app_id, target_rom_id, allow_stranded):
        result = await self._version_switch_service.switch_version(app_id, target_rom_id, allow_stranded)
        if result.get("success"):
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "version_switch")
        return result

    @migration_blocked
    @sync_active_blocked
    async def get_prune_preview(self, request):
        return await self._prune_service.get_prune_preview(request)

    async def stage_prune_installed_selection(self, request):
        return await self._prune_service.stage_prune_installed_selection(request)

    @prune_exclusive_start
    @migration_blocked
    @sync_active_blocked
    async def start_prune(self, request):
        return await self._prune_service.start_prune(request)

    # Deliberately undecorated, like cancel_prune: a frontend that just mounted
    # has to be able to disown leases stranded by the context before it, and a
    # stranded lease is exactly what would otherwise refuse this call.
    async def release_orphaned_prune_leases(self):
        released = await release_orphaned_frontend_leases(self)
        return {"success": True, "released": released}

    # Deliberately undecorated: stopping the run is the one operation that must
    # stay reachable while the prune claim is held.
    async def cancel_prune(self, run_id):
        return await self._prune_service.cancel_prune(run_id)

    async def report_prune_action(self, request):
        return await self._prune_service.report_prune_action(request)

    async def wait_for_prune_release(self, run_id):
        return await self._prune_service.wait_for_prune_release(run_id)

    async def release_prune_conflict_lease(self, lease_token):
        await release_prune_gate_lease(self, str(lease_token))
        return {"success": True, "message": "Operation lease released."}

    async def renew_prune_conflict_lease(self, lease_token):
        renewed = await renew_prune_gate_lease(self, str(lease_token))
        if not renewed:
            return {
                "success": False,
                "reason": "stale_lease",
                "message": "Operation lease is no longer active.",
            }
        return {"success": True, "message": "Operation lease renewed."}

    # ── Firmware delegation to FirmwareService ──────────────

    async def get_firmware_status(self):
        return await self._firmware_service.get_firmware_status()

    @migration_blocked
    async def download_all_firmware(self, platform_slug):
        return await self._firmware_service.download_all_firmware(platform_slug)

    @migration_blocked
    async def download_required_firmware(self, platform_slug):
        return await self._firmware_service.download_required_firmware(platform_slug)

    async def check_platform_bios(self, platform_slug):
        # Platform-level BIOS check (the frontend callable sends only the slug);
        # no per-game core to thread, so the system default drives the filter.
        return await self._firmware_service.check_platform_bios(platform_slug)

    async def get_bios_status(self, rom_id):
        return await self._game_detail_service.get_bios_status(rom_id)

    @migration_blocked
    async def delete_platform_bios(self, platform_slug):
        return await self._firmware_service.delete_platform_bios(platform_slug)

    async def check_xemu_config_alignment(self):
        return await self._firmware_service.check_xemu_alignment()

    # ── Sync delegation to LibraryService ─────────────────────

    async def get_platforms(self):
        return await self._sync_service.get_platforms()

    @migration_blocked
    async def save_platform_sync(self, platform_id, enabled):
        return self._sync_service.save_platform_sync(platform_id, enabled)

    @migration_blocked
    async def set_all_platforms_sync(self, enabled):
        return await self._sync_service.set_all_platforms_sync(enabled)

    async def get_collections(self):
        return await self._sync_service.get_collections()

    @migration_blocked
    async def save_collection_sync(self, collection_id, kind, enabled):
        return self._sync_service.save_collection_sync(collection_id, kind, enabled)

    @migration_blocked
    async def save_collections_sync(self, collection_ids, kind, enabled):
        return self._sync_service.save_collections_sync(collection_ids, kind, enabled)

    @migration_blocked
    async def set_all_collections_sync(self, enabled, scope=None):
        return await self._sync_service.set_all_collections_sync(enabled, scope)

    async def save_collection_platform_groups(self, enabled):
        return self._settings_service.save_collection_platform_groups(enabled)

    async def save_retroachievements_warning(self, enabled):
        return self._settings_service.save_retroachievements_warning(enabled)

    async def save_auto_sync(self, enabled):
        return self._settings_service.save_auto_sync(enabled)

    async def save_skip_preview(self, enabled):
        return self._settings_service.save_skip_preview(enabled)

    async def set_collection_owner_scope(self, scope):
        return self._settings_service.set_collection_owner_scope(scope)

    async def set_collection_naming_mode(self, mode):
        return self._settings_service.set_collection_naming_mode(mode)

    async def set_collection_name_style(self, style):
        return self._settings_service.set_collection_name_style(style)

    async def set_cover_style(self, style):
        return self._settings_service.set_cover_style(style)

    # ── The plugin's own Steam collections (ownership record) ──

    async def get_owned_steam_collections(self):
        return await self.loop.run_in_executor(None, self._steam_collection_service.get_owned_steam_collections)

    async def record_owned_steam_collection(self, collection_id, family, source_name, display_name, yielded_to):
        return await self.loop.run_in_executor(
            None,
            self._steam_collection_service.record_owned_steam_collection,
            collection_id,
            family,
            source_name,
            display_name,
            yielded_to,
        )

    async def forget_owned_steam_collection(self, collection_id):
        return await self.loop.run_in_executor(
            None, self._steam_collection_service.forget_owned_steam_collection, collection_id
        )

    async def get_installed_rom_app_ids(self):
        return await self.loop.run_in_executor(None, self._steam_collection_service.get_installed_rom_app_ids)

    async def save_installed_roms_collection(self, enabled):
        return self._settings_service.save_installed_roms_collection(enabled)

    async def get_family_collection_games(self):
        return await self.loop.run_in_executor(None, self._steam_collection_service.get_family_collection_games)

    async def save_family_collections(self, enabled):
        return self._settings_service.save_family_collections(enabled)

    async def save_platform_family(self, slug, family):
        return self._settings_service.save_platform_family(slug, family)

    async def finish_steam_collection_adoption(self):
        return await self.loop.run_in_executor(None, self._steam_collection_service.finish_steam_collection_adoption)

    @migration_blocked
    @prune_active_blocked
    async def start_sync(self):
        return self._sync_service.start_sync()

    async def cancel_sync(self, run_id):
        return self._sync_service.cancel_sync(run_id)

    async def sync_heartbeat(self):
        return self._sync_service.sync_heartbeat()

    @migration_blocked
    @prune_active_blocked
    async def sync_preview(self):
        return await self._sync_service.sync_preview()

    @migration_blocked
    @prune_active_blocked
    async def sync_apply_delta(self, preview_id):
        return await self._sync_service.sync_apply_delta(preview_id)

    async def sync_cancel_preview(self):
        return self._sync_service.sync_cancel_preview()

    async def get_pending_preview(self):
        return self._sync_service.get_pending_preview()

    async def get_sync_status(self):
        return self._sync_service.get_sync_status()

    async def get_session_budget_status(self):
        return await self._sync_service.get_session_budget_status()

    @prune_active_blocked
    async def report_unit_results(self, rom_id_to_app_id, run_id, unit_id, chunk_index):
        return await self._sync_service.report_unit_results(rom_id_to_app_id, run_id, unit_id, chunk_index)

    async def get_registry_platforms(self):
        return self._sync_service.get_registry_platforms()

    @migration_blocked
    @sync_active_blocked
    @prune_active_blocked
    async def remove_platform_shortcuts(self, platform_slug):
        result = await self._shortcut_removal_service.remove_platform_shortcuts(platform_slug)
        if result.get("success") and result.get("app_ids"):
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "shortcut_removal")
        return result

    @migration_blocked
    @sync_active_blocked
    @prune_active_blocked
    async def remove_all_shortcuts(self):
        result = self._shortcut_removal_service.remove_all_shortcuts()
        if result.get("success") and result.get("app_ids"):
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "shortcut_removal")
        return result

    @prune_active_blocked
    async def report_removal_results(self, removed_rom_ids, lease_token):
        try:
            return await self._shortcut_removal_service.report_removal_results(removed_rom_ids)
        finally:
            await release_prune_gate_lease(self, str(lease_token))

    @prune_active_blocked
    async def reconcile_shortcuts(self, live_app_ids):
        return await self._shortcut_removal_service.reconcile_live_shortcuts(live_app_ids)

    async def get_artwork_base64(self, rom_id):
        return await self._artwork_service.get_artwork_base64(rom_id)

    @prune_active_blocked
    async def fetch_cover_base64(self, rom_id):
        return await self._artwork_service.fetch_cover_base64(rom_id)

    @migration_blocked
    @prune_active_blocked
    async def refresh_cover_artwork(self, rom_id):
        return await self._artwork_service.refresh_cover(int(rom_id))

    @migration_blocked
    @sync_active_blocked
    @prune_active_blocked
    async def cleanup_orphaned_grid_images(self, live_app_ids, dry_run):
        return await self._artwork_service.cleanup_orphaned_grid_images(live_app_ids, dry_run)

    @migration_blocked
    @prune_active_blocked
    async def clear_sync_cache(self):
        return self._sync_service.clear_sync_cache()

    async def get_sync_stats(self):
        return self._sync_service.get_sync_stats()

    @prune_active_blocked
    async def evaluate_launch(self, steam_app_id):
        verdict = await self._launch_gate_service.evaluate(steam_app_id)
        return asdict(verdict)

    async def check_local_drift(self, rom_id):
        return await self._launch_gate_service.check_local_drift(rom_id)

    @prune_active_blocked
    async def get_rom_relaunch_options(self, rom_id):
        """Return one lease-bearing relaunch item, a gate failure, or ``None``.

        The Play-button funnel re-confirms the shortcut's launch command from
        this just before launch to heal mid-session ``launch_options`` drift
        (#1150). The lease covers the subsequent frontend Steam write.
        """
        item = await self.loop.run_in_executor(None, self._relaunch_options_resolver.relaunch_item_for_rom, int(rom_id))
        if item is not None:
            item["success"] = True
            item["prune_lease_token"] = await acquire_prune_conflict_lease(self, "launch_reconfirm")
        return item

    async def probe_reachability(self):
        return await self._connection_service.probe_reachability()

    @prune_active_blocked
    async def refresh_save_status(self, rom_id):
        # Fire-and-forget: schedule the background status check (which re-reads
        # the conflict state and emits ``save_status_updated``) and return
        # immediately so the frontend never blocks on the round-trip. Mirrors the
        # create_task pattern in services/saves/slots/switching.py (same call,
        # same target); check_save_status_background owns its own error handling.
        task = self.loop.create_task(self._save_sync_service.check_save_status_background(int(rom_id)))
        await retain_prune_conflict(self, task, "refresh_save_status")
        return {"success": True}

    async def stop_running_game(self, rom_id):
        """Terminate the RetroDECK instance running *rom_id*.

        Backs the game-detail running overlay's Stop Game action. Steam's own
        ``TerminateApp`` cannot end these games — the shortcut execs ``flatpak
        run``, whose portal-started sandbox is not under Steam's reaper — so the
        kill runs backend-side over the flatpak instance's host processes. The
        ROM is what picks the instance: RetroDECK can have several live at once,
        and only the one running this ROM may be signalled.
        """
        return await self._game_process_service.stop_running_game(int(rom_id))

    @prune_active_blocked
    async def finalize_game_session(self, rom_id):
        result = await self._session_lifecycle_service.finalize(rom_id)
        return asdict(result)

    # ── Download delegation to DownloadService ──────────────

    @migration_blocked
    @prune_active_blocked
    async def start_download(
        self, rom_id, replace_existing=False, candidate_path=None, collision_choice=None, page_saw_candidate=False
    ):
        """Start a download, refusing when this game is already on the device.

        ``candidate_path`` names the file the adopt dialog was showing when the
        user chose Download over it: with ``replace_existing`` it is removed and
        its saves carried to the canonical name, which is what that dialog's
        second confirmation promises. ``collision_choice`` answers the save
        collision that carry can raise. ``page_saw_candidate`` reports what the
        game page told the user, so a page that found a copy can never end in a
        silent download.
        """
        result = await self._download_service.start_download(
            rom_id, replace_existing, candidate_path, collision_choice, page_saw_candidate
        )
        task = self._download_service.task_for_rom(int(rom_id)) if result.get("success") else None
        if task is not None:
            await retain_prune_conflict(self, task, "start_download")
        return result

    @migration_blocked
    @prune_active_blocked
    async def adopt_existing_rom(self, rom_id, candidate_path=None, collision_choice=None):
        """Record content already on disk as this ROM's install, without downloading.

        ``candidate_path`` names an entry elsewhere in the platform directory when
        the user picked one the search offered — it is renamed into place, saves
        and savestates with it. ``collision_choice`` answers the second dialog
        (``"overwrite"`` / ``"keep"``) and is null until that dialog has been
        shown.
        """
        result = await self._rom_adoption_service.adopt_existing_rom(rom_id, candidate_path, collision_choice)
        # Only a bound ROM gets a lease: the lease covers the frontend's write of
        # the launch command onto the shortcut, and an unbound ROM has no
        # shortcut to write to, so the frontend would hold the token to its full
        # TTL with nothing to release it. Same guard the download-complete emit
        # applies (``_emit_with_prune_continuation``).
        if result.get("success") and result.get("app_id") is not None:
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "adopt_existing_rom")
        return result

    async def verify_existing_content(self, rom_id, candidate_path=None):
        """Compare content already on disk against RomM's checksums for this ROM.

        ``candidate_path`` picks the entry to check when the user is deciding
        about one the search offered; null checks this ROM's own target path.
        """
        return await self._rom_adoption_service.verify_existing_content(rom_id, candidate_path)

    async def cancel_download(self, rom_id):
        return self._download_service.cancel_download(rom_id)

    async def pause_download(self, rom_id):
        return self._download_service.pause_download(rom_id)

    @migration_blocked
    @prune_active_blocked
    async def resume_download(self, rom_id):
        result = await self._download_service.resume_download(rom_id)
        task = self._download_service.task_for_rom(int(rom_id)) if result.get("success") else None
        if task is not None:
            await retain_prune_conflict(self, task, "resume_download")
        return result

    async def get_download_queue(self):
        return self._download_service.get_download_queue()

    async def clear_completed_downloads(self):
        return self._download_service.clear_completed_downloads()

    async def get_installed_rom(self, rom_id):
        return self._download_service.get_installed_rom(rom_id)

    @migration_blocked
    @prune_active_blocked
    async def remove_rom(self, rom_id):
        result = await self._rom_removal_service.remove_rom(rom_id)
        if result.get("success"):
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "rom_uninstall")
        return result

    @migration_blocked
    @sync_active_blocked
    @prune_active_blocked
    async def uninstall_all_roms(self):
        result = await self._rom_removal_service.uninstall_all_roms()
        if result.get("app_ids"):
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "bulk_uninstall")
        return result

    # ── Save Sync / Playtime delegation to services ──────────

    async def ensure_device_registered(self):
        return await self._save_sync_service.ensure_device_registered()

    async def list_devices(self):
        return await self._save_sync_service.list_devices()

    @prune_active_blocked
    async def get_save_status(self, rom_id):
        return await self._save_sync_service.get_save_status(rom_id)

    async def check_core_change(self, rom_id):
        return self._save_sync_service.check_core_change(rom_id)

    @migration_blocked
    @prune_active_blocked
    async def pre_launch_sync(self, rom_id):
        return await self._save_sync_service.pre_launch_sync(rom_id)

    @migration_blocked
    @prune_active_blocked
    async def sync_rom_saves(self, rom_id):
        return await self._save_sync_service.sync_rom_saves(rom_id)

    @prune_active_blocked
    async def get_save_slots(self, rom_id):
        return await self._save_sync_service.get_save_slots(rom_id)

    async def get_slot_saves(self, rom_id, slot):
        return await self._save_sync_service.get_slot_saves(rom_id, slot)

    @migration_blocked
    @prune_active_blocked
    async def switch_slot(self, rom_id, new_slot):
        return await self._save_sync_service.switch_slot(rom_id, new_slot)

    async def get_slot_delete_info(self, rom_id, slot):
        return await self._save_sync_service.get_slot_delete_info(rom_id, slot)

    @migration_blocked
    @prune_active_blocked
    async def delete_slot(self, rom_id, slot):
        return await self._save_sync_service.delete_slot(rom_id, slot)

    async def is_save_tracking_configured(self, rom_id):
        return self._save_sync_service.is_save_tracking_configured(rom_id)

    async def get_save_setup_info(self, rom_id):
        return await self._save_sync_service.get_save_setup_info(rom_id)

    @migration_blocked
    @prune_active_blocked
    async def confirm_slot_choice(
        self, rom_id, chosen_slot, migrate=False, migrate_from_slot=None, use_server_on_conflict=False
    ):
        return await self._save_sync_service.confirm_slot_choice(
            rom_id, chosen_slot, migrate, migrate_from_slot, use_server_on_conflict
        )

    @migration_blocked
    @prune_active_blocked
    async def sync_all_saves(self):
        return await self._save_sync_service.sync_all_saves()

    @migration_blocked
    @prune_active_blocked
    async def resolve_sync_conflict(self, rom_id, filename, server_save_id, action):
        return await self._save_sync_service.resolve_sync_conflict(rom_id, filename, server_save_id, action)

    async def get_save_sync_settings(self):
        return self._save_sync_service.get_save_sync_settings()

    @migration_blocked
    async def update_save_sync_settings(self, settings):
        return self._save_sync_service.update_save_sync_settings(settings)

    async def get_savestate_backup_settings(self):
        return self._savestate_service.get_backup_settings()

    @migration_blocked
    async def update_savestate_backup_settings(self, settings):
        return self._savestate_service.update_backup_settings(settings)

    @migration_blocked
    @prune_active_blocked
    async def delete_local_saves(self, rom_id):
        return self._save_sync_service.delete_local_saves(rom_id)

    @migration_blocked
    @prune_active_blocked
    async def delete_platform_saves(self, platform_slug):
        return self._save_sync_service.delete_platform_saves(platform_slug)

    async def saves_list_file_versions(self, rom_id, slot, filename):
        return await self._save_sync_service.list_file_versions(rom_id, slot, filename)

    @migration_blocked
    @prune_active_blocked
    async def saves_rollback_to_version(self, rom_id, slot, save_id):
        return await self._save_sync_service.rollback_to_version(rom_id, slot, save_id)

    @migration_blocked
    @prune_active_blocked
    async def copy_save_to_slot(self, rom_id, save_id, target_slot):
        return await self._save_sync_service.copy_save_to_slot(rom_id, save_id, target_slot)

    async def check_retroachievements_start(self, rom_id):
        """Return ``{"warning": str | None}``: one notice when RetroAchievements will not work this session.

        Also brings the ROM's emulator's own achievement pop-ups in line with "Show achievements in
        Core", when the emulator is not running yet.
        """
        await self._ra_popups_service.apply_for_rom(int(rom_id))
        return await self._retroachievements_check_service.check_session_start(int(rom_id))

    async def check_retroachievements_end(self, rom_id):
        """Return ``{"warning": str | None}``: one notice when the session's RetroAchievements login failed.

        Also re-applies "Show achievements in Core" to the emulator now that it has exited.
        """
        await self._ra_popups_service.apply_for_rom(int(rom_id))
        return await self._retroachievements_check_service.check_session_end(int(rom_id))

    async def publish_now_playing(self, rom_id, app_id, started_at_ms):
        """Publish the running ROM for other plugins; ``{success, record}`` (no cover yet)."""
        return await self._now_playing_service.publish(int(rom_id), int(app_id), int(started_at_ms))

    async def resolve_now_playing_cover(self, rom_id, app_id):
        """Add the ROM's public cover URL to its record; ``{success, record}``, ``record`` None once ended."""
        return await self._now_playing_service.resolve_cover(int(rom_id), int(app_id))

    async def get_rom_public_card(self, rom_id):
        """The downloads bridge's per-ROM card: shown platform name, Steam appId, public cover URL or None."""
        return await self._now_playing_service.public_card(int(rom_id))

    async def clear_now_playing(self, app_id):
        """Remove the record of a game that ended."""
        return await self._now_playing_service.clear(int(app_id))

    @prune_active_blocked
    async def record_session_start(self, rom_id):
        result = self._playtime_service.record_session_start(rom_id)
        # Fire-and-forget: drain any offline play-session backlog into RomM's
        # native ingest on the next launch; returns immediately so the launch is
        # never blocked on the round-trip. flush_pending_sessions owns its own
        # error handling (best-effort, offline-safe).
        task = self._schedule_playtime_flush()
        await retain_prune_conflict(self, task, "record_session_start")
        return result

    def _schedule_playtime_flush(self):
        """Kick off the offline play-session flush as a tracked background task.

        Keeps a strong ref in ``_playtime_flush_tasks`` so the loop cannot GC the
        task mid-flush, prunes it on completion, and lets ``_unload`` cancel any
        still pending. The set is created lazily so a bare ``Plugin()`` works too.
        """
        tasks = getattr(self, "_playtime_flush_tasks", None)
        if tasks is None:
            tasks = set()
            self._playtime_flush_tasks = tasks
        task = self.loop.create_task(self._playtime_service.flush_pending_sessions())
        tasks.add(task)
        task.add_done_callback(tasks.discard)
        return task

    async def get_all_playtime(self):
        return self._playtime_service.get_all_playtime()

    @prune_active_blocked
    async def reconcile_playtime(self, rom_id):
        return await self._playtime_service.reconcile_playtime(int(rom_id))

    async def get_playtime_scope_notice(self):
        """Report whether the token lacks the play-session read scope.

        Returns ``{"pending": bool}``. ``pending`` is set when a reconcile GET
        403'd because the stored token predates the ``roms.user.read`` scope
        (#1280) — the frontend surfaces a persistent "sign in again to enable
        cross-device playtime" banner. Non-consuming (mirrors
        ``get_settings_reset_notice``): the durable flag is cleared only by a
        later successful reconcile GET or a fresh sign-in, so the banner stays up
        across reloads until the user re-authenticates.
        """
        return self._playtime_service.get_scope_notice()

    # ── SGDB delegation to SteamGridService ───────────────────────

    @prune_active_blocked
    async def get_sgdb_artwork_base64(self, rom_id, asset_type_num):
        result = await self._sgdb_service.get_sgdb_artwork_base64(rom_id, asset_type_num)
        if result.get("base64") is not None:
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "sgdb_artwork")
        return result

    async def verify_sgdb_api_key(self, api_key=None):
        return await self._sgdb_service.verify_sgdb_api_key(api_key)

    async def save_sgdb_api_key(self, api_key):
        return self._sgdb_service.save_sgdb_api_key(api_key)

    @prune_active_blocked
    async def save_shortcut_icon(self, app_id, icon_base64):
        return await self._sgdb_service.save_shortcut_icon(app_id, icon_base64)

    @prune_active_blocked
    async def get_sgdb_resolution(self, rom_id):
        return await self._sgdb_service.get_sgdb_resolution(rom_id)

    async def search_sgdb_games(self, term):
        return await self._sgdb_service.search_sgdb_games(term)

    @prune_active_blocked
    async def apply_sgdb_game_id(self, rom_id, sgdb_id):
        return await self._sgdb_service.apply_sgdb_game_id(rom_id, sgdb_id)

    # ── Game case cover art (CaseArtService) ──────────────────

    async def list_case_art(self, rom_id):
        return await self._case_art_service.list_case_art(rom_id)

    @prune_active_blocked
    async def get_case_art_source(self, rom_id, grid_id=None, refresh=False):
        result = await self._case_art_service.get_case_art_source(rom_id, grid_id, refresh)
        if result.get("base64") is not None:
            result["prune_lease_token"] = await acquire_prune_conflict_lease(self, "case_art")
        return result

    @prune_active_blocked
    async def save_case_art(self, rom_id, grid_id, png_base64, manual=False):
        return await self._case_art_service.save_case_art(rom_id, grid_id, png_base64, manual)

    # ── Metadata delegation to MetadataService ────────────────

    async def get_rom_metadata(self, rom_id):
        return self._metadata_service.get_rom_metadata(rom_id)

    async def get_metadata_cache_page(self, offset, limit):
        return self._metadata_service.get_metadata_cache_page(offset, limit)

    async def get_app_id_rom_id_map(self):
        return self._metadata_service.get_app_id_rom_id_map()

    @prune_active_blocked
    async def get_installed_relaunch_options(self):
        """Return lease-bearing relaunch items for installed and bound ROMs.

        The frontend uses them to heal Steam-shortcut drift at startup (#1043).
        """
        items = await self.loop.run_in_executor(None, self._startup_healing_service.get_installed_relaunch_options)
        token = await acquire_prune_conflict_lease(self, "installed_reconcile") if items else None
        return {"success": True, "items": items, "prune_lease_token": token}

    # ── Achievements delegation to AchievementsService ───────

    async def get_achievements(self, rom_id):
        return await self._achievements_service.get_achievements(rom_id)

    async def get_achievement_progress(self, rom_id):
        return await self._achievements_service.get_achievement_progress(rom_id)

    # ── Achievement goals, notes and unlock timeline ──────────

    async def get_achievement_journal(self, rom_id):
        return await self.loop.run_in_executor(None, self._achievement_journal_service.get_journal, rom_id)

    async def save_achievement_notes(self, rom_id, text):
        return await self.loop.run_in_executor(None, self._achievement_journal_service.save_notes, rom_id, text)

    async def pin_achievement_goal(self, rom_id, achievement):
        return await self.loop.run_in_executor(None, self._achievement_journal_service.pin_goal, rom_id, achievement)

    async def unpin_achievement_goal(self, rom_id, achievement_id):
        return await self.loop.run_in_executor(
            None, self._achievement_journal_service.unpin_goal, rom_id, achievement_id
        )

    async def record_achievement_goal_unlocks(self, rom_id, unlocks):
        return await self.loop.run_in_executor(
            None, self._achievement_journal_service.record_goal_unlocks, rom_id, unlocks
        )

    async def get_achievement_goals(self):
        return await self.loop.run_in_executor(None, self._achievement_journal_service.get_goals_overview)

    async def refresh_achievement_goals(self):
        return await self._achievement_journal_service.refresh_goals()

    async def get_unlock_timeline(self, days, force):
        return await self._achievement_journal_service.get_unlock_timeline(days, force)

    async def get_achievement_game_links(self, rom_id):
        return await self._achievement_journal_service.get_game_links(rom_id)

    async def get_recent_ra_unlocks(self, limit):
        """The achievements bridge's recent unlocks (library games only; needs the Web API key)."""
        return await self._achievement_journal_service.get_recent_unlocks(limit)

    async def get_live_ra_unlocks(self):
        """The achievements bridge's live unlocks (the last minutes; for Core's toasts; needs the Web API key)."""
        return await self._achievement_journal_service.get_live_unlocks()

    async def save_ra_show_in_core(self, enabled):
        """Persist "Show achievements in Core" and mute or restore the emulators' own pop-ups."""
        return await self._ra_popups_service.save_show_in_core(enabled)

    async def get_closest_ra_completions(self, limit):
        """The achievements bridge's started, unfinished games closest to 100%, from the snapshot."""
        return await self.loop.run_in_executor(None, self._achievement_journal_service.get_closest_to_complete, limit)

    async def verify_ra_web_api(self, username, api_key):
        return await self._achievement_journal_service.verify_web_api(username, api_key)

    async def save_ra_web_api(self, username, api_key):
        return await self.loop.run_in_executor(None, self._achievement_journal_service.save_web_api, username, api_key)

    async def clear_ra_web_api(self):
        return await self.loop.run_in_executor(None, self._achievement_journal_service.clear_web_api)

    # ── The Collector: console pages ───────────────────────────

    async def get_console_games(self, platform_slug, offset, limit):
        """Return one page of a console's games with their save-sync and achievement chips."""
        return await self.loop.run_in_executor(
            None, self._console_shelf_service.get_console_games, platform_slug, offset, limit
        )

    @prune_active_blocked
    async def refresh_console_achievements(self):
        return await self._achievements_service.refresh_progress_snapshot()

    # ── Migration delegation to MigrationService ──────────────

    @prune_active_blocked
    async def migrate_retrodeck_files(self, conflict_strategy=None):
        return await self._migration_service.migrate_retrodeck_files(conflict_strategy)

    async def get_migration_status(self):
        return await self._migration_service.get_migration_status()

    async def get_save_sort_migration_status(self):
        return await self._migration_service.get_save_sort_migration_status()

    @prune_active_blocked
    async def migrate_save_sort_files(self, conflict_strategy=None):
        return await self._migration_service.migrate_save_sort_files(conflict_strategy)

    async def dismiss_save_sort_migration(self):
        return self._migration_service.dismiss_save_sort_migration()

    async def dismiss_retrodeck_migration(self):
        return self._migration_service.dismiss_retrodeck_migration()

    async def refresh_migration_state(self):
        return await self._migration_service.refresh_state()

    async def get_settings_reset_notice(self):
        """Report whether a corrupt ``settings.json`` was reset at boot.

        Reads the persistent ``_settings_reset_notice`` marker from the live
        settings dict (written by bootstrap when ``load_settings`` quarantined an
        unparseable file). Returns ``{"pending": bool, "backed_up_to": str |
        None}``. Non-consuming — the marker survives a plugin reload and is
        cleared only by an explicit user acknowledgement in the QAM
        (``dismiss_settings_reset_notice``), so the frontend banner + game-detail
        cards stay up until the user dismisses. A clean boot returns
        ``{"pending": False, "backed_up_to": None}``.
        """
        notice = self.settings.get("_settings_reset_notice")
        return {"pending": notice is not None, "backed_up_to": (notice or {}).get("backed_up_to")}

    async def dismiss_settings_reset_notice(self):
        """Acknowledge the corrupt-settings reset, clearing the persistent marker.

        The user's explicit ack in the QAM — pops ``_settings_reset_notice`` and
        persists, so the banner and game-detail cards stay down across reloads.
        Returns ``{"success": True}``.
        """
        return self._settings_service.dismiss_settings_reset_notice()


def _update_unavailable() -> dict[str, Any]:
    return {
        "success": False,
        "reason": "unsupported",
        "message": "The update channel could not load; reinstall The Collector from Decky.",
    }
