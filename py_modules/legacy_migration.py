"""One-time copy of the plugin's own folders from its "romm-dock" install.

Decky keys a plugin's settings, data and logs by its install folder:
DECKY_HOME/settings/<folder>, DECKY_HOME/data/<folder> and DECKY_HOME/logs/<folder>.
The Collector installs as "eternal-collector" since 0.34.0 (Core installs and
updates it there); before, it lived in "romm-dock". On first start, before the
install check or anything else touches these folders, this module copies the
old folders into the new ones:

- it only copies: nothing in the old folders is moved, changed or deleted;
- a file that already exists in the new folder is never overwritten;
- settings and data are copied only into a new folder that is still empty
  (a folder the plugin already wrote to is newer and is left alone); logs are
  merged file by file, because Decky writes its own log there before the
  plugin starts and old and new log names never collide;
- files are copied as opaque bytes: nothing is read, parsed or logged (the
  settings hold the RomM token and API keys), except SQLite databases;
- a SQLite database (romm_sync.db) is copied with SQLite's online backup, so a
  copy taken while the old plugin still has it open is consistent; its -wal,
  -shm and -journal companions are not copied (the backup already holds their
  content). In the copy only, absolute paths that pointed into the old
  settings, data or plugin folder (for example each ROM's cover_path,
  <data>/covers/<rom_id>.png) are rewritten to the new folders. Recorded
  launch commands (applied_launch_options) are left as Steam has them, so the
  next sync compares against what Steam really holds;
- each file is copied to a temporary name and renamed into place, so an
  interrupted copy never leaves a truncated file under the real name;
- a marker file in the new settings folder (.eternal-collector-migration.json)
  records the result. "done" or "none" means it never runs again; "partial"
  (an error happened) means the next start retries only the kinds that did
  not finish.

Not copied, because the plugin rebuilds them: data/plugin-update (the old
self-update channel's downloads, snapshots and leftovers) and the copy of the
native save-sync library the plugin makes for itself.

Steam's shortcuts still run bin/rom-launcher(.exe) from the old plugin folder;
the frontend moves them to this folder's launcher (src/utils/launcherRehome.ts).

Standard library only: this module must import on Decky's frozen Windows Python,
and before the rest of the plugin (main.py runs it ahead of the install check).
"""

from __future__ import annotations

import contextlib
import json
import os
import shutil
import sqlite3
import time
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping, Sequence

PLUGIN_ID = "eternal-collector"
# "romm-dock" is the folder every RomM-Dock and Collector build used; "The
# Collector" and "RomM-Dock" are where an install by plugin name would have gone.
LEGACY_FOLDER_NAMES = ("romm-dock", "The Collector", "RomM-Dock")
MARKER_NAME = ".eternal-collector-migration.json"
TEMP_SUFFIX = ".eternal-migrating"
KINDS = ("settings", "data", "logs")
# Top-level entries never copied, per kind.
SKIPPED_ENTRIES = {"data": ("plugin-update", "native")}
# Folders never copied at any depth, per kind.
SKIPPED_DIR_NAMES: dict[str, Sequence[str]] = {}
# Kinds merged file by file even when the new folder already holds files.
MERGED_KINDS = ("logs",)

SQLITE_HEADER = b"SQLite format 3\x00"
SQLITE_COMPANIONS = ("-wal", "-shm", "-journal")
# Columns whose stored paths are not rewritten in the copied database: they
# record what Steam's shortcuts hold, and Steam is not changed by this copy.
UNREWRITTEN_COLUMN_MARKERS = ("launch_options",)


def _same_dir(first: str, second: str) -> bool:
    if os.path.normcase(os.path.abspath(first)) == os.path.normcase(os.path.abspath(second)):
        return True
    try:
        return os.path.samefile(first, second)
    except OSError:
        return False


def _find_source(target: str, legacy_names: Sequence[str]) -> str:
    parent = os.path.dirname(os.path.abspath(target))
    for name in legacy_names:
        candidate = os.path.join(parent, name)
        if os.path.isdir(candidate) and not os.path.islink(candidate) and not _same_dir(candidate, target):
            return candidate
    return ""


def _is_empty(target: str) -> bool:
    if not os.path.isdir(target):
        return True
    for name in os.listdir(target):
        if name == MARKER_NAME or name.endswith(TEMP_SUFFIX):
            continue
        return False
    return True


def _remove_leftover_temp_files(target: str) -> None:
    """Remove this module's own temporary files from an interrupted run."""
    if not os.path.isdir(target):
        return
    for directory, subdirectories, files in os.walk(target, followlinks=False):
        subdirectories[:] = [name for name in subdirectories if not os.path.islink(os.path.join(directory, name))]
        for name in files:
            if name.endswith(TEMP_SUFFIX):
                path = os.path.join(directory, name)
                if os.path.isfile(path) and not os.path.islink(path):
                    os.remove(path)


def _is_sqlite(path: str) -> bool:
    try:
        with open(path, "rb") as handle:
            return handle.read(len(SQLITE_HEADER)) == SQLITE_HEADER
    except OSError:
        return False


def _text_columns(connection: sqlite3.Connection) -> list[tuple[str, str]]:
    pairs = []
    tables = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ).fetchall()
    for (table,) in tables:
        for column in connection.execute(f'PRAGMA table_info("{table}")').fetchall():
            name, declared = column[1], str(column[2] or "").upper()
            if any(marker in name.lower() for marker in UNREWRITTEN_COLUMN_MARKERS):
                continue
            if declared in ("", "TEXT") or "CHAR" in declared or "CLOB" in declared or "TEXT" in declared:
                pairs.append((table, name))
    return pairs


def rewrite_paths(connection: sqlite3.Connection, rewrites: Mapping[str, str]) -> int:
    """Point absolute paths under each old folder at the new one; returns rows changed."""
    changed = 0
    columns = _text_columns(connection)
    for old, new in rewrites.items():
        if not old or not new or old == new:
            continue
        for separator in ("/", "\\"):
            prefix = old.rstrip("/\\") + separator
            target = new.rstrip("/\\") + separator
            for table, column in columns:
                cursor = connection.execute(
                    f'UPDATE "{table}" SET "{column}" = ? || substr("{column}", ?) '
                    f'WHERE typeof("{column}") = ? AND substr("{column}", 1, ?) = ?',
                    (target, len(prefix) + 1, "text", len(prefix), prefix),
                )
                changed += max(cursor.rowcount, 0)
    return changed


def _backup_sqlite(origin: str, temporary: str, rewrites: Mapping[str, str]) -> None:
    """Consistent copy of a database that may be open elsewhere, paths rewritten in the copy."""
    try:
        source = sqlite3.connect(
            "file:" + origin.replace("\\", "/").replace("?", "%3f").replace("#", "%23") + "?mode=ro",
            uri=True,
            timeout=30,
        )
        source.execute("SELECT count(*) FROM sqlite_master").fetchone()
    except sqlite3.Error:
        source = sqlite3.connect(origin, timeout=30)
    try:
        target = sqlite3.connect(temporary)
        try:
            source.backup(target)
            if rewrites:
                with target:
                    rewrite_paths(target, rewrites)
        finally:
            target.close()
    finally:
        source.close()


def _copy_file_missing(origin: str, destination: str, rewrites: Mapping[str, str] | None = None) -> bool:
    if os.path.lexists(destination):
        return False
    temporary = destination + TEMP_SUFFIX
    if os.path.lexists(temporary):
        os.remove(temporary)
    if _is_sqlite(origin):
        _backup_sqlite(origin, temporary, rewrites or {})
        for suffix in SQLITE_COMPANIONS:
            if os.path.lexists(temporary + suffix):
                os.remove(temporary + suffix)
    else:
        shutil.copy2(origin, temporary)
    if os.path.lexists(destination):
        # Written by someone else meanwhile: theirs is newer.
        os.remove(temporary)
        return False
    os.replace(temporary, destination)
    return True


def _copy_tree_missing(
    source: str,
    target: str,
    skipped: Sequence[str],
    skipped_dirs: Sequence[str] = (),
    rewrites: Mapping[str, str] | None = None,
) -> list[str]:
    """Copy regular files under source that do not exist under target.

    Returns the relative paths copied. Symbolic links are never followed.
    """
    copied: list[str] = []
    os.makedirs(target, exist_ok=True)
    for directory, subdirectories, files in os.walk(source, followlinks=False):
        relative = os.path.relpath(directory, source)
        if relative == ".":
            subdirectories[:] = [name for name in subdirectories if name not in skipped]
            files = [name for name in files if name not in skipped and name != MARKER_NAME]
        subdirectories[:] = sorted(
            name
            for name in subdirectories
            if name not in skipped_dirs and not os.path.islink(os.path.join(directory, name))
        )
        destination_dir = target if relative == "." else os.path.join(target, relative)
        if os.path.lexists(destination_dir) and not os.path.isdir(destination_dir):
            continue
        os.makedirs(destination_dir, exist_ok=True)
        databases = {name for name in files if _is_sqlite(os.path.join(directory, name))}
        for name in sorted(files):
            if name.endswith(TEMP_SUFFIX):
                continue
            if any(name == database + suffix for database in databases for suffix in SQLITE_COMPANIONS):
                continue
            origin = os.path.join(directory, name)
            if os.path.islink(origin) or not os.path.isfile(origin):
                continue
            if _copy_file_missing(origin, os.path.join(destination_dir, name), rewrites):
                copied.append(name if relative == "." else os.path.join(relative, name).replace(os.sep, "/"))
    return copied


def _read_marker(path: str) -> dict[str, Any] | None:
    try:
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def _write_marker(path: str, data: dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    temporary = path + TEMP_SUFFIX
    with open(temporary, "w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=2, sort_keys=True)
    os.replace(temporary, path)


def _summarise(copied: list[str]) -> str:
    tops: dict[str, int] = {}
    for name in copied:
        top = name.split("/", 1)[0] + "/" if "/" in name else name
        tops[top] = tops.get(top, 0) + 1
    return ", ".join(f"{top} ({count} files)" if top.endswith("/") else top for top, count in sorted(tops.items()))


def migrate_legacy_folders(
    settings_dir: str,
    data_dir: str,
    log_dir: str,
    log: Callable[[str], None] | None = None,
    legacy_names: Sequence[str] = LEGACY_FOLDER_NAMES,
    copy_tree: Callable[..., list[str]] = _copy_tree_missing,
    plugin_dir: str = "",
) -> dict[str, object]:
    """Copy the old settings, data and logs into this plugin's folders, once.

    *plugin_dir* (this plugin's own folder) lets paths that pointed into the
    old plugin folder be rewritten in the copied database too.

    Returns a summary with "status": "done" (finished now), "already" (marker
    says it finished before), "none" (no old folder), "partial" (a kind failed
    and will be retried on the next start) or "error" (nothing could be
    recorded). Never raises.
    """

    def note(message: str) -> None:
        if log is not None:
            with contextlib.suppress(Exception):
                log(message)

    summary: dict[str, object] = {"status": "none", "sources": {}, "copied": {}, "skipped": {}, "errors": {}}
    try:
        if not settings_dir:
            summary["status"] = "error"
            return summary
        targets = {"settings": settings_dir, "data": data_dir, "logs": log_dir}
        marker_path = os.path.join(os.path.abspath(settings_dir), MARKER_NAME)
        previous = _read_marker(marker_path)
        if previous and previous.get("status") in ("done", "none"):
            summary["status"] = "already"
            return summary
        previous_completed = list(previous.get("completed", [])) if previous else []
        previous_started = list(previous.get("started", [])) if previous else []

        sources = {kind: _find_source(path, legacy_names) if path else "" for kind, path in targets.items()}
        summary["sources"] = {kind: os.path.basename(path) for kind, path in sources.items() if path}
        rewrites = {sources[kind]: os.path.abspath(targets[kind]) for kind in KINDS if sources[kind] and targets[kind]}
        if plugin_dir:
            old_plugin_dir = _find_source(plugin_dir, legacy_names)
            if old_plugin_dir:
                rewrites[old_plugin_dir] = os.path.abspath(plugin_dir)
        if not any(sources.values()):
            _write_marker(marker_path, {"version": 1, "plugin": PLUGIN_ID, "status": "none", "at": int(time.time())})
            return summary

        state = {
            "version": 1,
            "plugin": PLUGIN_ID,
            "status": "partial",
            "sources": summary["sources"],
            "started": previous_started,
            "completed": previous_completed,
            "copied": dict(previous.get("copied", {})) if previous else {},
            "skipped": {},
            "errors": {},
            "at": int(time.time()),
        }
        copied_now: dict[str, int] = {}
        for kind in KINDS:
            source, target = sources[kind], targets[kind]
            if kind in previous_completed:
                continue
            if not source or not target:
                state["completed"].append(kind)
                continue
            resumed = kind in previous_started
            if kind not in MERGED_KINDS and not resumed and not _is_empty(target):
                # This plugin already wrote here: its data is newer than the old folder's.
                state["skipped"][kind] = "new folder not empty"
                state["completed"].append(kind)
                note(f"Migration: {kind} not copied from '{os.path.basename(source)}': the new folder already has data")
                continue
            if kind not in state["started"]:
                state["started"].append(kind)
            _write_marker(marker_path, state)
            try:
                _remove_leftover_temp_files(target)
                copied = copy_tree(
                    source, target, SKIPPED_ENTRIES.get(kind, ()), SKIPPED_DIR_NAMES.get(kind, ()), rewrites
                )
            except Exception as exc:
                state["errors"][kind] = type(exc).__name__
                note(
                    f"Migration: copying {kind} from '{os.path.basename(source)}' failed "
                    f"({type(exc).__name__}); will retry on next start"
                )
                continue
            copied_now[kind] = len(copied)
            state["copied"][kind] = int(state["copied"].get(kind, 0)) + len(copied)
            state["completed"].append(kind)
            note(f"Migration: copied {kind} from '{os.path.basename(source)}': {_summarise(copied) or 'nothing new'}")

        state["status"] = "partial" if state["errors"] else "done"
        state["at"] = int(time.time())
        _write_marker(marker_path, state)
        summary.update(status=state["status"], copied=copied_now, skipped=state["skipped"], errors=state["errors"])
    except Exception as exc:
        summary["status"] = "error"
        note(f"Migration of the old plugin folders failed: {type(exc).__name__}")
    return summary
