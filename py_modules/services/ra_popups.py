"""RaPopupsService — "Show achievements in Core": the emulators' own RetroAchievements pop-ups muted.

Owns the user's switch (``ra_show_in_core``, on by default) and the decision of
when an emulator's pop-up and chime settings are written: when the switch
changes (every RetroAchievements emulator the library launches), and around a
ROM session (that ROM's emulator, at its start when the emulator is not running
yet and again at its end once it has exited, so the next launch is silent even
if the emulator rewrote its settings). A write is refused while the emulator
runs, and whenever the running processes cannot be read. Tracking, the login
and hardcore are never touched (``domain.ra_popups`` writes only pop-up and
sound switches). Core shows the unlocks as its own toasts instead, read from
the achievements bridge.

The settings files' text never reaches this service: the store answers in
outcome words.
"""

from __future__ import annotations

import ntpath
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from domain.iso_time import epoch_to_iso
from domain.ra_popups import POPUP_FILES, RUNNING, SHOW_IN_CORE_SETTING, UNKNOWN
from domain.retroachievements import emulator_exe_from_command, identify_emulator

if TYPE_CHECKING:
    import asyncio
    import logging

    from services.protocols import Clock, DebugLogger, EmulatorPopupStore, SettingsPersister, UnitOfWorkFactory


@dataclass(frozen=True)
class RaPopupsServiceConfig:
    """Frozen wiring bundle handed to ``RaPopupsService.__init__``.

    Carries the event loop and Unit-of-Work factory (to read the ROMs' recorded
    launch commands off the loop thread), the live settings dict and its
    persister (for the switch), the pop-up store, the clock that stamps a
    write's backup folder, the logger and the debug logger.
    """

    loop: asyncio.AbstractEventLoop
    uow_factory: UnitOfWorkFactory
    settings: dict[str, Any]
    settings_persister: SettingsPersister
    store: EmulatorPopupStore
    clock: Clock
    logger: logging.Logger
    log_debug: DebugLogger


@dataclass(frozen=True)
class _Emulator:
    emulator_id: str
    exe: str


class RaPopupsService:
    """The "Show achievements in Core" switch and the pop-up writes it calls for."""

    def __init__(self, *, config: RaPopupsServiceConfig) -> None:
        self._loop = config.loop
        self._uow_factory = config.uow_factory
        self._settings = config.settings
        self._settings_persister = config.settings_persister
        self._store = config.store
        self._clock = config.clock
        self._logger = config.logger
        self._log_debug = config.log_debug

    def show_in_core(self) -> bool:
        """Whether Core shows the unlocks and the emulators' own pop-ups are muted."""
        return self._settings.get(SHOW_IN_CORE_SETTING, True) is not False

    async def save_show_in_core(self, enabled: object) -> dict[str, Any]:
        """Persist the switch, then mute (or restore) the pop-ups of every emulator the library launches.

        ``{success, show_in_core, results: [{emulator, outcome}]}``; an emulator that is
        running is left for its session's end (``running``).
        """
        self._settings[SHOW_IN_CORE_SETTING] = enabled is True
        self._settings_persister.save_settings()
        results = await self._loop.run_in_executor(None, self._apply_all_io)
        return {"success": True, "show_in_core": self.show_in_core(), "results": results}

    async def apply_for_rom(self, rom_id: int) -> dict[str, Any]:
        """Bring *rom_id*'s emulator in line with the switch; ``{success, outcome}`` (``none`` when nothing applies)."""
        try:
            outcome = await self._loop.run_in_executor(None, self._apply_rom_io, rom_id)
        except Exception as exc:
            self._log_debug(f"ra popups: rom {rom_id} failed: {exc}")
            outcome = UNKNOWN
        return {"success": True, "outcome": outcome}

    def _apply_rom_io(self, rom_id: int) -> str:
        with self._uow_factory() as uow:
            rom = uow.roms.get(rom_id)
        emulator = _emulator_of(rom.applied_launch_options) if rom is not None else None
        if emulator is None:
            return "none"
        return self._apply(emulator)

    def _apply_all_io(self) -> list[dict[str, str]]:
        with self._uow_factory() as uow:
            commands = [rom.applied_launch_options for rom in uow.roms.iter_all()]
        emulators: dict[str, _Emulator] = {}
        for command in commands:
            emulator = _emulator_of(command)
            if emulator is not None:
                emulators.setdefault(emulator.exe.lower(), emulator)
        return [{"emulator": e.emulator_id, "outcome": self._apply(e)} for e in emulators.values()]

    def _apply(self, emulator: _Emulator) -> str:
        running = self._store.running_executable_names()
        if running is None:
            return UNKNOWN
        if ntpath.basename(emulator.exe).lower() in running:
            return RUNNING
        muted = self.show_in_core()
        stamp = epoch_to_iso(self._clock.time())
        result = self._store.set_popups(emulator.emulator_id, ntpath.dirname(emulator.exe), muted, stamp)
        self._log_debug(f"ra popups: {emulator.emulator_id} {'muted' if muted else 'restored'}: {result.outcome}")
        if result.backup:
            self._logger.info("ra popups: %s updated (backup %s)", result.path, result.backup)
        return result.outcome


def _emulator_of(command: str | None) -> _Emulator | None:
    exe = emulator_exe_from_command(command)
    emulator = identify_emulator(exe) if exe else None
    if exe is None or emulator is None or emulator.emulator_id not in POPUP_FILES:
        return None
    return _Emulator(emulator.emulator_id, exe)
