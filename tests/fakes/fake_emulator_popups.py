"""In-memory ``EmulatorPopupStore`` for service tests: canned outcomes and running processes, recorded writes."""

from __future__ import annotations

from domain.ra_popups import WRITTEN, PopupWrite


class FakeEmulatorPopupStore:
    """Answers ``outcome`` for every write; ``running`` is the process list (``None``: cannot be read)."""

    def __init__(self, *, outcome: str = WRITTEN, running: frozenset[str] | None = frozenset()) -> None:
        self.outcome = outcome
        self.running = running
        self.writes: list[tuple[str, str, bool, str]] = []

    def set_popups(self, emulator_id: str, emulator_dir: str, muted: bool, stamp: str) -> PopupWrite:
        self.writes.append((emulator_id, emulator_dir, muted, stamp))
        backup = f"{emulator_dir}\\.romm-backup\\ra-popups\\x" if self.outcome == WRITTEN else None
        return PopupWrite(self.outcome, f"{emulator_dir}\\settings", backup)

    def running_executable_names(self) -> frozenset[str] | None:
        return self.running
