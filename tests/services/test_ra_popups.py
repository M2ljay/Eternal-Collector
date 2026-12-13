"""Tests for ``RaPopupsService``: the switch, the session writes, and the refusal while an emulator runs."""

from __future__ import annotations

import asyncio
import logging

import pytest
from fakes.fake_emulator_popups import FakeEmulatorPopupStore
from fakes.fake_unit_of_work import FakeUnitOfWork, FakeUnitOfWorkFactory
from fakes.system_time import FakeClock

from domain.ra_popups import RUNNING, UNKNOWN, WRITTEN
from domain.rom import Rom
from services.ra_popups import RaPopupsService, RaPopupsServiceConfig

RA_CMD = r'"C:\E\RetroArch\retroarch.exe" -L "C:\E\RetroArch\cores\snes9x_libretro.dll" "C:\roms\snes\g.sfc"'
PCSX2_CMD = r'"C:\E\PCSX2-Qt\pcsx2-qtx64.exe" -nogui "C:\roms\ps2\g.chd"'
PPSSPP_CMD = r'"C:\E\PPSSPP\PPSSPPWindows64.exe" "C:\roms\psp\g.iso"'


class _Persister:
    def __init__(self) -> None:
        self.saves = 0

    def save_settings(self) -> None:
        self.saves += 1


def _rom(rom_id: int, command: str | None) -> Rom:
    return Rom(
        rom_id=rom_id,
        platform_slug="snes",
        name="g",
        fs_name="g",
        shortcut_app_id=40 + rom_id,
        last_synced_at="2026-01-01T00:00:00+00:00",
        applied_launch_options=command,
    )


@pytest.fixture
def event_loop():
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


def _make(event_loop, *, store=None, settings=None):
    uow = FakeUnitOfWork()
    for rom in (_rom(1, RA_CMD), _rom(2, RA_CMD), _rom(3, PCSX2_CMD), _rom(4, PPSSPP_CMD), _rom(5, None)):
        uow.roms.save(rom)
    store = store or FakeEmulatorPopupStore()
    persister = _Persister()
    service = RaPopupsService(
        config=RaPopupsServiceConfig(
            loop=event_loop,
            uow_factory=FakeUnitOfWorkFactory(uow),
            settings=settings if settings is not None else {},
            settings_persister=persister,
            store=store,
            clock=FakeClock(),
            logger=logging.getLogger("test.ra_popups"),
            log_debug=lambda _line: None,
        )
    )
    return service, store, persister


def test_on_by_default(event_loop):
    service, _, _ = _make(event_loop)
    assert service.show_in_core() is True


def test_session_write_mutes_the_roms_emulator(event_loop):
    service, store, _ = _make(event_loop)
    assert event_loop.run_until_complete(service.apply_for_rom(3)) == {"success": True, "outcome": WRITTEN}
    assert store.writes == [("pcsx2", r"C:\E\PCSX2-Qt", True, "2026-01-01T00:00:00+00:00")]


def test_refused_while_the_emulator_runs_or_when_processes_cannot_be_read(event_loop):
    service, store, _ = _make(event_loop, store=FakeEmulatorPopupStore(running=frozenset({"retroarch.exe"})))
    assert event_loop.run_until_complete(service.apply_for_rom(1))["outcome"] == RUNNING
    service, store2, _ = _make(event_loop, store=FakeEmulatorPopupStore(running=None))
    assert event_loop.run_until_complete(service.apply_for_rom(1))["outcome"] == UNKNOWN
    assert store.writes == [] and store2.writes == []


def test_emulators_outside_the_brief_and_roms_without_a_command_are_left_alone(event_loop):
    service, store, _ = _make(event_loop)
    assert event_loop.run_until_complete(service.apply_for_rom(4))["outcome"] == "none"
    assert event_loop.run_until_complete(service.apply_for_rom(5))["outcome"] == "none"
    assert event_loop.run_until_complete(service.apply_for_rom(99))["outcome"] == "none"
    assert store.writes == []


def test_switch_off_restores_every_library_emulator_once(event_loop):
    settings: dict = {}
    service, store, persister = _make(event_loop, settings=settings)
    result = event_loop.run_until_complete(service.save_show_in_core(False))
    assert settings["ra_show_in_core"] is False and persister.saves == 1
    assert result["show_in_core"] is False
    assert sorted(r["emulator"] for r in result["results"]) == ["pcsx2", "retroarch"], "one write per emulator"
    assert all(muted is False for (_e, _d, muted, _s) in store.writes)
