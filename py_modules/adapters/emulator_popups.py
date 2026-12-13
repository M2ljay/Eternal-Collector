"""Emulator pop-up settings adapter — the file writes behind "Show achievements in Core".

Reads one emulator's settings file from the folder holding its exe, hands the
text to ``domain.ra_popups`` for the edit, and takes the backup leg of the
destructive-op rule: the file is copied to
``<emulator folder>/.romm-backup/ra-popups/<stamp>/`` first, then replaced only
while it still holds what was read. The text (which may hold the emulator's
login) is never kept, returned or logged; a write answers with an outcome word
and two paths.
"""

from __future__ import annotations

import os
import shutil
from typing import TYPE_CHECKING

from domain.ra_popups import (
    CHANGED,
    FAILED,
    MISSING,
    POPUP_FILES,
    REFUSED,
    UNCHANGED,
    WRITTEN,
    PopupWrite,
    popup_backup_name,
    popup_text,
)

if TYPE_CHECKING:
    import logging
    from collections.abc import Callable

_BOM = b"\xef\xbb\xbf"
_PART_PREFIX = ".romm-part-"
_MAX_BYTES = 4 * 1024 * 1024


class EmulatorPopupsAdapter:
    """Mutes or restores an emulator's own achievement pop-ups in its settings file."""

    def __init__(
        self, *, logger: logging.Logger, running_executable_names: Callable[[], frozenset[str] | None]
    ) -> None:
        self._logger = logger
        self._running = running_executable_names

    def running_executable_names(self) -> frozenset[str] | None:
        return self._running()

    def set_popups(self, emulator_id: str, emulator_dir: str, muted: bool, stamp: str) -> PopupWrite:
        layout = POPUP_FILES.get(emulator_id)
        if layout is None:
            return PopupWrite(REFUSED)
        path = os.path.join(emulator_dir, *layout.parts)
        try:
            read = self._read(path)
            if read is None:
                return PopupWrite(MISSING, path)
            bom, text = read
            new_text = popup_text(emulator_id, text, muted)
            if new_text is None:
                return PopupWrite(REFUSED, path)
            if new_text == text:
                return PopupWrite(UNCHANGED, path)
            backup = os.path.join(emulator_dir, *popup_backup_name(stamp).split("/"), os.path.basename(path))
            os.makedirs(os.path.dirname(backup), exist_ok=True)
            if os.path.lexists(backup):
                return PopupWrite(CHANGED, path)
            shutil.copy2(path, backup)
            if self._read(path) != read:
                return PopupWrite(CHANGED, path, backup)
            tmp = os.path.join(os.path.dirname(path), _PART_PREFIX + os.path.basename(path))
            with open(tmp, "wb") as f:
                f.write(bom + new_text.encode("utf-8"))
            os.replace(tmp, path)
        except (OSError, UnicodeDecodeError) as exc:
            self._logger.warning(
                "ra popups: cannot update %s: %s", path, getattr(exc, "strerror", None) or type(exc).__name__
            )
            return PopupWrite(FAILED, path)
        return PopupWrite(WRITTEN, path, backup)

    @staticmethod
    def _read(path: str) -> tuple[bytes, str] | None:
        if os.path.islink(path) or not os.path.isfile(path) or os.path.getsize(path) > _MAX_BYTES:
            return None
        with open(path, "rb") as f:
            raw = f.read()
        bom = _BOM if raw.startswith(_BOM) else b""
        return bom, raw[len(bom) :].decode("utf-8")
