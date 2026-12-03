"""The one-time copy of the old romm-dock folders into eternal-collector's (py_modules/legacy_migration.py)."""

from __future__ import annotations

import ast
import json
import os
import sqlite3
import sys
from pathlib import Path

import legacy_migration as migration
import pytest

from adapters.eternal_core import CORE_PUBLISHER, CORE_UNINSTALL_KEY, core_manages_updates

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def home(tmp_path):
    return tmp_path / "homebrew"


def _new(home, kind):
    return home / kind / "eternal-collector"


def _old(home, kind, folder="romm-dock"):
    return home / kind / folder


def _write(path, text="x"):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def _make_db(path, old_data, old_plugin):
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path)
    con.execute("PRAGMA journal_mode=WAL")
    con.execute(
        "CREATE TABLE roms (rom_id INTEGER PRIMARY KEY, cover_path TEXT, applied_launch_options TEXT, n INTEGER)"
    )
    con.execute(
        "INSERT INTO roms VALUES (1, ?, ?, 5)",
        (os.path.join(str(old_data), "covers", "1.png"), f'"{old_plugin}{os.sep}bin{os.sep}rom-launcher" -x'),
    )
    con.execute("INSERT INTO roms VALUES (2, ?, NULL, 6)", ("/elsewhere/2.png",))
    con.commit()
    return con  # kept open: the old plugin still running


def _run(home, plugin_dir="", **kwargs):
    logs = []
    summary = migration.migrate_legacy_folders(
        str(_new(home, "settings")),
        str(_new(home, "data")),
        str(_new(home, "logs")),
        log=logs.append,
        plugin_dir=plugin_dir,
        **kwargs,
    )
    return summary, logs


def _marker(home):
    return json.loads((_new(home, "settings") / migration.MARKER_NAME).read_text(encoding="utf-8"))


def _snapshot(home):
    return {
        str(p): p.read_bytes()
        for p in home.rglob("*")
        # The database's own bytes move when the old plugin's connection checkpoints its WAL.
        if p.is_file() and "eternal-collector" not in p.parts and not p.name.startswith("romm_sync.db")
    }


def test_fresh_install_writes_none_once(home):
    summary, _ = _run(home)
    assert summary["status"] == "none"
    assert _marker(home)["status"] == "none"
    assert _run(home)[0]["status"] == "already"


def test_copies_once_with_a_consistent_database_and_rewritten_paths(home):
    old_data, old_plugin = _old(home, "data"), home / "plugins" / "romm-dock"
    new_plugin = home / "plugins" / "eternal-collector"
    _write(_old(home, "settings") / "settings.json", '{"romm_token": "secret"}')
    con = _make_db(old_data / "romm_sync.db", old_data, old_plugin)
    con.execute("INSERT INTO roms VALUES (3, 'uncommitted?', NULL, 7)")  # pending in the WAL, then committed
    con.commit()
    _write(old_data / "covers" / "1.png", "png")
    _write(old_data / "plugin-update" / "download" / "romm-dock-0.33.0-win.42.zip", "zip")
    _write(old_data / "native" / "gavel.dll", "dll")
    _write(_old(home, "logs") / "romm-dock.log", "old log")
    before = _snapshot(home)

    summary, logs = _run(home, plugin_dir=str(new_plugin))
    con.close()

    assert summary["status"] == "done"
    assert _marker(home)["status"] == "done"
    new_data = _new(home, "data")
    assert (_new(home, "settings") / "settings.json").read_text(encoding="utf-8") == '{"romm_token": "secret"}'
    assert (new_data / "covers" / "1.png").is_file()
    assert not (new_data / "plugin-update").exists()
    assert not (new_data / "native").exists()
    assert not any(p.name.endswith(("-wal", "-shm", migration.TEMP_SUFFIX)) for p in new_data.iterdir())
    rows = (
        sqlite3.connect(new_data / "romm_sync.db")
        .execute("SELECT rom_id, cover_path, applied_launch_options, n FROM roms ORDER BY rom_id")
        .fetchall()
    )
    assert rows[0][1] == os.path.join(str(new_data), "covers", "1.png")
    assert rows[0][2] == f'"{old_plugin}{os.sep}bin{os.sep}rom-launcher" -x', (
        "recorded launch commands stay as Steam has them"
    )
    assert rows[0][3] == 5
    assert rows[1][1] == "/elsewhere/2.png"
    assert [r[0] for r in rows] == [1, 2, 3]
    assert (_new(home, "logs") / "romm-dock.log").is_file()
    assert _snapshot(home) == before, "the old folders must not change"
    old_rows = sqlite3.connect(old_data / "romm_sync.db").execute("SELECT rom_id, cover_path FROM roms").fetchall()
    assert old_rows[0] == (1, os.path.join(str(old_data), "covers", "1.png")), "the old database is never rewritten"
    assert len(old_rows) == 3
    assert not any("secret" in line for line in logs)


def test_newer_data_is_kept(home):
    _write(_old(home, "settings") / "settings.json", "old")
    _write(_old(home, "data") / "covers" / "1.png", "old")
    _write(_new(home, "data") / "romm_sync.db", "new")
    summary, _ = _run(home)
    assert summary["skipped"] == {"data": "new folder not empty"}
    assert not (_new(home, "data") / "covers").exists()
    assert (_new(home, "settings") / "settings.json").read_text(encoding="utf-8") == "old"


def test_a_failed_kind_is_partial_and_retried(home):
    _write(_old(home, "settings") / "settings.json", "old")
    _write(_old(home, "data") / "covers" / "1.png", "png")

    def failing(source, target, skipped, skipped_dirs, rewrites):
        if Path(source).parent.name == "data":
            raise PermissionError("in use")
        return migration._copy_tree_missing(source, target, skipped, skipped_dirs, rewrites)

    summary, logs = _run(home, copy_tree=failing)
    assert summary["status"] == "partial"
    assert summary["errors"] == {"data": "PermissionError"}
    assert any("will retry" in line for line in logs)
    summary, _ = _run(home)
    assert summary["status"] == "done"
    assert summary["copied"] == {"data": 1}


def test_rewrite_paths_handles_both_separators_and_only_prefixes(tmp_path):
    con = sqlite3.connect(":memory:")
    con.execute("CREATE TABLE t (a TEXT, b, c INTEGER, applied_launch_options TEXT)")
    con.executemany(
        "INSERT INTO t VALUES (?, ?, ?, ?)",
        [
            ("C:\\h\\data\\romm-dock\\covers\\1.png", "/h/data/romm-dock/x", 1, "C:\\h\\data\\romm-dock\\y"),
            ("C:\\h\\data\\romm-dock-other\\1.png", "C:\\h\\data\\romm-dock", 2, None),
        ],
    )
    changed = migration.rewrite_paths(
        con,
        {
            "C:\\h\\data\\romm-dock": "C:\\h\\data\\eternal-collector",
            "/h/data/romm-dock": "/h/data/eternal-collector",
        },
    )
    assert changed == 2
    assert con.execute("SELECT a, b, c, applied_launch_options FROM t").fetchall() == [
        (
            "C:\\h\\data\\eternal-collector\\covers\\1.png",
            "/h/data/eternal-collector/x",
            1,
            "C:\\h\\data\\romm-dock\\y",
        ),
        ("C:\\h\\data\\romm-dock-other\\1.png", "C:\\h\\data\\romm-dock", 2, None),
    ]


def test_module_imports_only_the_standard_library():
    allowed = set((ROOT / "tests" / "runtime" / "decky_frozen_stdlib.txt").read_text().split()) | set(
        sys.builtin_module_names
    )
    for name in ("py_modules/legacy_migration.py", "py_modules/adapters/eternal_core.py"):
        for node in ast.walk(ast.parse((ROOT / name).read_text(encoding="utf-8"))):
            modules = (
                [a.name for a in node.names]
                if isinstance(node, ast.Import)
                else ([node.module] if isinstance(node, ast.ImportFrom) and node.module else [])
            )
            for module in modules:
                top = module.split(".")[0]
                assert top in allowed or top == "winreg", f"{name} imports {module}"


def test_main_runs_the_copy_before_the_install_check():
    source = (ROOT / "main.py").read_text(encoding="utf-8")
    assert source.index("legacy_migration.migrate_legacy_folders(") < source.index(
        "PRE_IMPORT_CHECK = check_install_before_import("
    )
    assert source.index("from core_bootstrap import") < source.index("import legacy_migration")


def test_core_is_never_detected_off_windows():
    if sys.platform != "win32":
        assert core_manages_updates() is False
    assert CORE_UNINSTALL_KEY == r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Playhub"
    assert CORE_PUBLISHER == "Eternal"
