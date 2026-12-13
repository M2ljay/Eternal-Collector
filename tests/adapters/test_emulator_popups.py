"""Tests for ``EmulatorPopupsAdapter``: backup first, replace only an unchanged file, nothing secret leaves."""

from __future__ import annotations

import logging
import os

from adapters.emulator_popups import EmulatorPopupsAdapter
from domain.ra_popups import CHANGED, MISSING, REFUSED, UNCHANGED, WRITTEN

STAMP = "2026-12-13T20:00:00Z"
TOKEN = "SuperSecretToken123"


def _adapter(running=frozenset()):
    return EmulatorPopupsAdapter(logger=logging.getLogger("test.popups"), running_executable_names=lambda: running)


def _write(path, data: bytes) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)


def test_writes_with_a_backup_and_keeps_the_bom(tmp_path, caplog):
    ini = tmp_path / "inis" / "PCSX2.ini"
    original = b"\xef\xbb\xbf[Achievements]\r\nEnabled = true\r\nToken = " + TOKEN.encode() + b"\r\n"
    _write(str(ini), original)
    with caplog.at_level(logging.DEBUG):
        result = _adapter().set_popups("pcsx2", str(tmp_path), True, STAMP)
    assert result.outcome == WRITTEN
    assert result.backup == str(tmp_path / ".romm-backup" / "ra-popups" / "2026-12-13T20-00-00Z" / "PCSX2.ini")
    with open(result.backup, "rb") as f:
        assert f.read() == original
    data = ini.read_bytes()
    assert data.startswith(b"\xef\xbb\xbf")
    assert b"Notifications = false\r\nSoundEffects = false\r\n" in data
    assert TOKEN not in repr(result)
    assert TOKEN not in caplog.text


def test_unchanged_missing_and_refused(tmp_path):
    adapter = _adapter()
    assert adapter.set_popups("dolphin", str(tmp_path), True, STAMP).outcome == MISSING
    cfg = tmp_path / "retroarch.cfg"
    _write(str(cfg), b'cheevos_visibility_unlock = "true"\ncheevos_visibility_unlock = "true"\n')
    assert adapter.set_popups("retroarch", str(tmp_path), True, STAMP).outcome == REFUSED
    assert adapter.set_popups("ppsspp", str(tmp_path), True, STAMP).outcome == REFUSED
    _write(str(cfg), b"x = 1\n")
    assert adapter.set_popups("retroarch", str(tmp_path), True, STAMP).outcome == WRITTEN
    assert adapter.set_popups("retroarch", str(tmp_path), True, "2026-12-13T20:01:00Z").outcome == UNCHANGED
    assert not os.path.exists(tmp_path / ".romm-backup" / "ra-popups" / "2026-12-13T20-01-00Z"), "no write, no backup"


def test_an_existing_backup_is_never_overwritten(tmp_path):
    _write(str(tmp_path / "settings.ini"), b"[Cheevos]\nEnabled = true\n")
    backup = tmp_path / ".romm-backup" / "ra-popups" / "2026-12-13T20-00-00Z" / "settings.ini"
    _write(str(backup), b"older")
    assert _adapter().set_popups("duckstation", str(tmp_path), True, STAMP).outcome == CHANGED
    assert backup.read_bytes() == b"older"
    assert (tmp_path / "settings.ini").read_bytes() == b"[Cheevos]\nEnabled = true\n"


def test_running_names_come_from_the_injected_reader():
    assert _adapter(frozenset({"retroarch.exe"})).running_executable_names() == frozenset({"retroarch.exe"})
