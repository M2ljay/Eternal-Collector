"""Pure rules for muting an emulator's own RetroAchievements pop-ups and chimes.

What belongs here: which settings file and which keys carry an emulator's
achievement pop-ups and sounds, the values that mute or restore them, and the
text edit that changes exactly those lines. Tracking, the login and hardcore are
never among them: a key this module writes is a notification or sound switch and
nothing else, and every other line, the order and the line endings stay as they
were. A layout the emulator could read differently from this module (a repeated
section, a repeated key) is refused, never edited.

- RetroArch (``retroarch.cfg``, no sections, ``key = "value"``): the
  ``cheevos_visibility_*`` switches and ``cheevos_unlock_sound_enable``.
- PCSX2 (``inis/PCSX2.ini``, ``[Achievements]``): ``Notifications`` and
  ``SoundEffects``.
- DuckStation (``settings.ini``, ``[Cheevos]``, the section its RetroAchievements
  settings live in, see ``domain.retroachievements.duckstation_status``):
  ``Notifications`` and ``SoundEffects``.
- Dolphin (``User/Config/RetroAchievements.ini``, ``[Achievements]``):
  ``ShowAchievementNotifications``, as the Mark V brief names it. Not checked
  against Dolphin's source; Dolphin keeps a key it does not read, so the edit is
  harmless if it has no effect.

PPSSPP is left alone: its pop-ups are not covered by the brief. Reading and
writing the files is ``adapters/emulator_popups.py``'s job, and the file text
(which may hold a login) never leaves that adapter.

No I/O. Pure functions only.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from domain.retroachievements import (
    DOLPHIN,
    DOLPHIN_RA_INI,
    DUCKSTATION,
    DUCKSTATION_INI,
    PCSX2,
    PCSX2_INI,
    RETROARCH,
    RETROARCH_CFG,
)

# The user's "Show achievements in Core" switch in settings.json.
SHOW_IN_CORE_SETTING = "ra_show_in_core"

RETROARCH_POPUP_KEYS: tuple[str, ...] = (
    "cheevos_visibility_unlock",
    "cheevos_visibility_mastery",
    "cheevos_visibility_lboard_start",
    "cheevos_visibility_lboard_submit",
    "cheevos_visibility_lboard_cancel",
    "cheevos_visibility_lboard_trackers",
    "cheevos_visibility_progress_tracker",
    "cheevos_visibility_account",
    "cheevos_unlock_sound_enable",
)


@dataclass(frozen=True)
class PopupFile:
    """Where one emulator keeps its achievement pop-up switches, relative to its exe's folder."""

    emulator_id: str
    parts: tuple[str, ...]
    # ``None`` for a file without sections (retroarch.cfg).
    section: str | None
    keys: tuple[str, ...]
    on_word: str
    off_word: str
    quoted: bool


POPUP_FILES: dict[str, PopupFile] = {
    RETROARCH: PopupFile(RETROARCH, RETROARCH_CFG, None, RETROARCH_POPUP_KEYS, "true", "false", True),
    PCSX2: PopupFile(PCSX2, PCSX2_INI, "Achievements", ("Notifications", "SoundEffects"), "true", "false", False),
    DUCKSTATION: PopupFile(
        DUCKSTATION, DUCKSTATION_INI, "Cheevos", ("Notifications", "SoundEffects"), "true", "false", False
    ),
    DOLPHIN: PopupFile(
        DOLPHIN, DOLPHIN_RA_INI, "Achievements", ("ShowAchievementNotifications",), "True", "False", False
    ),
}

# Outcomes of one write, as the adapter reports them (no file text ever).
WRITTEN = "written"
UNCHANGED = "unchanged"
MISSING = "missing"
REFUSED = "refused"
CHANGED = "changed"
RUNNING = "running"
UNKNOWN = "unknown"
FAILED = "failed"


@dataclass(frozen=True)
class PopupWrite:
    """What happened to one emulator's pop-up switches: an outcome above, the file and its backup (or ``None``)."""

    outcome: str
    path: str | None = None
    backup: str | None = None


_SECTION_RE = re.compile(r"^\s*\[([^\]]*)\]\s*$")
_KEY_RE = re.compile(r"^(\s*)([^=#;\[\s][^=]*?)(\s*=\s*)(.*?)(\s*)$")


def _newline(text: str) -> str:
    return "\r\n" if "\r\n" in text else "\n"


def _value(word: str, quoted: bool) -> str:
    return f'"{word}"' if quoted else word


def _key_of(line: str) -> str | None:
    match = _KEY_RE.match(line)
    return match.group(2).strip() if match else None


def _with_value(line: str, value: str) -> str:
    match = _KEY_RE.match(line)
    assert match is not None
    return f"{match.group(1)}{match.group(2)}{match.group(3)}{value}{match.group(5)}"


def set_values(text: str, section: str | None, values: dict[str, str]) -> str | None:
    """*text* with each key of *values* set in *section*, or ``None`` when the layout is ambiguous.

    A key already there keeps its spelling and spacing and gets the new value; a
    missing key is added after the section's last key line (at the end of a file
    without sections); a missing section is added at the end with its keys. A
    repeated section, or a key that appears more than once in it, is refused.
    Keys are matched without regard to case, as the emulators read them.
    """
    newline = _newline(text)
    lines = text.splitlines()
    wanted = {key.lower(): key for key in values}
    start, end = (0, len(lines)) if section is None else (None, None)
    if section is not None:
        for index, line in enumerate(lines):
            match = _SECTION_RE.match(line)
            if not match:
                continue
            name = match.group(1).strip().lower()
            if start is not None and end is None:
                end = index
            if name == section.lower():
                if start is not None:
                    return None
                start = index + 1
        if start is not None and end is None:
            end = len(lines)
    found: dict[str, int] = {}
    last_key = (start - 1) if start is not None else -1
    if start is not None and end is not None:
        for index in range(start, end):
            stripped = lines[index].strip()
            if not stripped or stripped[0] in "#;":
                continue
            if section is None and _SECTION_RE.match(lines[index]):
                continue
            key = _key_of(lines[index])
            if key is None:
                continue
            last_key = index
            lower = key.lower()
            if lower in wanted:
                if lower in found:
                    return None
                found[lower] = index
    for lower, index in found.items():
        lines[index] = _with_value(lines[index], values[wanted[lower]])
    missing = [f"{wanted[lower]} = {values[wanted[lower]]}" for lower in wanted if lower not in found]
    if missing:
        if start is None:
            if lines and lines[-1].strip():
                lines.append("")
            lines.append(f"[{section}]")
            lines.extend(missing)
        else:
            at = last_key + 1 if last_key >= start else start
            lines[at:at] = missing
    joined = newline.join(lines)
    if text.endswith(("\n", "\r")) or not text:
        joined += newline
    return joined


def popup_text(emulator_id: str, text: str, muted: bool) -> str | None:
    """*text* of *emulator_id*'s settings file with its pop-ups muted (or restored), or ``None`` when refused."""
    layout = POPUP_FILES.get(emulator_id)
    if layout is None:
        return None
    word = layout.off_word if muted else layout.on_word
    return set_values(text, layout.section, {key: _value(word, layout.quoted) for key in layout.keys})


def popup_backup_name(stamp: str) -> str:
    """The backup folder for one write, below the emulator's folder: ``.romm-backup/ra-popups/<stamp>``."""
    clean = re.sub(r"[^0-9A-Za-z-]", "-", stamp)
    return f".romm-backup/ra-popups/{clean}"
