"""Tests for ``AchievementJournalService`` over the fake unit of work and a fake RetroAchievements Web API."""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime
from typing import Any

import pytest
from fakes.fake_retroachievements_web import FakeRetroAchievementsWeb
from fakes.fake_unit_of_work import FakeUnitOfWork, FakeUnitOfWorkFactory
from fakes.system_time import FakeClock

from domain.ra_game_journal import MAX_NOTES_CHARS, AchievementGoal, RaGameJournal
from domain.rom import Rom
from domain.rom_achievement_progress import SNAPSHOT_FETCHED_AT_KEY, RomAchievementProgress
from lib.errors import RaWebApiError
from services.achievement_journal import (
    MAX_REFRESH_GAMES,
    AchievementJournalService,
    AchievementJournalServiceConfig,
)

KEY = "AbCdEf0123456789AbCdEf0123456789"
NOW = datetime(2026, 11, 26, 12, 0, tzinfo=UTC)


class _Persister:
    def __init__(self) -> None:
        self.saves = 0

    def save_settings(self) -> None:
        self.saves += 1


def _seed_rom(uow: FakeUnitOfWork, rom_id: int, *, ra_id: int | None, name: str = "Sonic", app_id: int | None = 5000):
    with uow:
        uow.roms.save(
            Rom(
                rom_id=rom_id,
                platform_slug="genesis",
                name=name,
                fs_name=f"{rom_id}.md",
                shortcut_app_id=app_id,
                last_synced_at="2026-01-01T00:00:00",
                ra_id=ra_id,
            )
        )


@pytest.fixture
def uow() -> FakeUnitOfWork:
    u = FakeUnitOfWork()
    _seed_rom(u, 1, ra_id=77)
    _seed_rom(u, 2, ra_id=None, name="Homebrew", app_id=5002)
    _seed_rom(u, 3, ra_id=88, name="Streets of Rage", app_id=None)
    return u


@pytest.fixture
def settings() -> dict[str, Any]:
    return {}


@pytest.fixture
def ra_web() -> FakeRetroAchievementsWeb:
    return FakeRetroAchievementsWeb()


@pytest.fixture
def persister() -> _Persister:
    return _Persister()


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock(now=NOW)


@pytest.fixture
def logs() -> list[str]:
    return []


@pytest.fixture
async def service(uow, settings, ra_web, persister, clock, logs) -> AchievementJournalService:
    return AchievementJournalService(
        config=AchievementJournalServiceConfig(
            uow_factory=FakeUnitOfWorkFactory(uow=uow),
            ra_web=ra_web,
            settings=settings,
            settings_persister=persister,
            loop=asyncio.get_running_loop(),
            logger=logging.getLogger("test.achievement_journal"),
            clock=clock,
            log_debug=logs.append,
        )
    )


def _configure(settings: dict[str, Any]) -> None:
    settings["ra_web_username"] = "Jamiras"
    settings["ra_web_api_key"] = KEY


def _achievement(achievement_id: object = 11, **overrides: Any) -> dict[str, Any]:
    return {
        "achievement_id": achievement_id,
        "title": f"Goal {achievement_id}",
        "description": "d",
        "points": 10,
    } | overrides


class TestJournal:
    def test_empty_journal_for_a_game_with_a_set(self, service):
        result = service.get_journal(1)
        assert result["success"] is True
        assert result["ra_game_id"] == 77
        assert result["game_title"] == "Sonic"
        assert result["goals"] == []
        assert result["notes"] == ""
        assert result["game_url"] == "https://retroachievements.org/game/77"
        assert result["web_api_configured"] is False

    @pytest.mark.parametrize(
        ("rom_id", "reason"),
        [(2, "no_ra_id"), (999, "not_found"), (0, "invalid_rom"), ("x", "invalid_rom"), (None, "invalid_rom")],
    )
    def test_bad_roms_use_the_canonical_failure_shape(self, service, rom_id, reason):
        result = service.get_journal(rom_id)
        assert result["success"] is False
        assert result["reason"] == reason
        assert isinstance(result["message"], str)

    def test_notes_round_trip_and_clearing_deletes_the_journal(self, service, uow):
        assert service.save_notes(1, "  spin dash  ")["notes"] == "spin dash"
        assert service.get_journal("1")["notes_updated_at"] == "2026-11-26T12:00:00+00:00"
        assert service.save_notes(1, "")["success"] is True
        assert uow.ra_game_journals.get(77) is None

    def test_notes_validation(self, service):
        assert service.save_notes(1, 5)["reason"] == "invalid_notes"
        result = service.save_notes(1, "n" * (MAX_NOTES_CHARS + 1))
        assert result["reason"] == "notes_too_long"
        assert service.save_notes(2, "x")["reason"] == "no_ra_id"

    def test_journal_is_shared_by_every_version_of_a_game(self, service, uow):
        _seed_rom(uow, 4, ra_id=77, name="Sonic (Rev 1)", app_id=None)
        service.save_notes(1, "shared")
        assert service.get_journal(4)["notes"] == "shared"


class TestGoals:
    def test_pin_unpin(self, service, uow):
        result = service.pin_goal(1, _achievement())
        assert result["success"] is True
        assert [g["achievement_id"] for g in result["goals"]] == [11]
        assert service.pin_goal(1, _achievement())["success"] is True
        assert service.unpin_goal(1, 11)["goals"] == []
        assert uow.ra_game_journals.get(77) is None

    def test_unpin_keeps_a_journal_with_notes(self, service, uow):
        service.save_notes(1, "keep")
        service.pin_goal(1, _achievement())
        service.unpin_goal(1, "11")
        journal = uow.ra_game_journals.get(77)
        assert journal is not None
        assert journal.notes == "keep"

    @pytest.mark.parametrize(
        "achievement",
        [
            None,
            "x",
            _achievement(achievement_id=0),
            _achievement(achievement_id="abc"),
            _achievement(title=""),
            _achievement(title=5),
            _achievement(points=-3),
            _achievement(points="10"),
        ],
    )
    def test_pin_validates_the_wire(self, service, achievement):
        result = service.pin_goal(1, achievement)
        assert result["success"] is False
        assert result["reason"] == "invalid_achievement"

    def test_unpin_validates(self, service):
        assert service.unpin_goal(1, "nope")["reason"] == "invalid_achievement"

    def test_record_unlocks_ticks_goals_off(self, service):
        service.pin_goal(1, _achievement(11))
        service.pin_goal(1, _achievement(12))
        result = service.record_goal_unlocks(
            1,
            [
                {"achievement_id": 11, "unlocked_at": "2025-02-14 15:45:38", "hardcore": True},
                {"achievement_id": 99, "unlocked_at": "2025-02-14 15:45:38", "hardcore": False},
                {"achievement_id": 12, "unlocked_at": "garbage"},
                "bad",
            ],
        )
        assert result == {"success": True, "changed": 1}
        goals = {g["achievement_id"]: g for g in service.get_journal(1)["goals"]}
        assert goals[11]["unlocked_at"] == "2025-02-14T15:45:38Z"
        assert goals[11]["unlocked_hardcore"] is True
        assert goals[12]["unlocked_at"] is None
        assert (
            service.record_goal_unlocks(1, [{"achievement_id": 11, "unlocked_at": "2025-02-15 00:00:00"}])["changed"]
            == 0
        )

    def test_record_unlocks_without_a_journal_writes_nothing(self, service, uow):
        assert service.record_goal_unlocks(1, [{"achievement_id": 11, "unlocked_at": "2025-02-14 15:45:38"}]) == {
            "success": True,
            "changed": 0,
        }
        assert uow.ra_game_journals.get(77) is None
        assert service.record_goal_unlocks(1, "x")["reason"] == "invalid_unlocks"

    def test_overview_orders_open_then_done_and_carries_app_ids(self, service, clock):
        service.pin_goal(3, _achievement(31))
        clock.advance(60)
        service.pin_goal(1, _achievement(11))
        service.pin_goal(1, _achievement(12))
        service.record_goal_unlocks(1, [{"achievement_id": 12, "unlocked_at": "2025-01-01 00:00:00"}])

        overview = service.get_goals_overview()
        assert [g["achievement_id"] for g in overview["goals"]] == [31, 11, 12]
        assert overview["open_count"] == 2
        by_id = {g["achievement_id"]: g for g in overview["goals"]}
        assert by_id[11]["app_id"] == 5000
        assert by_id[31]["app_id"] is None
        assert by_id[31]["rom_id"] == 3
        assert by_id[11]["rom_id"] == 1
        assert by_id[31]["game_title"] == "Streets of Rage"
        assert by_id[11]["achievement_url"] == "https://retroachievements.org/achievement/11"


class TestWebApiSettings:
    def test_save_masks_and_persists(self, service, settings, persister):
        assert service.save_web_api(" Jamiras ", KEY) == {"success": True}
        assert settings == {"ra_web_username": "Jamiras", "ra_web_api_key": KEY}
        assert persister.saves == 1
        assert service.web_api_configured() is True

    def test_mask_keeps_the_stored_key(self, service, settings):
        _configure(settings)
        assert service.save_web_api("Other", "••••") == {"success": True}
        assert settings["ra_web_api_key"] == KEY
        assert settings["ra_web_username"] == "Other"

    @pytest.mark.parametrize(
        ("username", "key", "reason"),
        [
            ("", KEY, "invalid_username"),
            ("bad name!", KEY, "invalid_username"),
            (None, KEY, "invalid_username"),
            ("Jamiras", "short", "invalid_api_key"),
            ("Jamiras", "has spaces in it 0123456789", "invalid_api_key"),
            ("Jamiras", None, "invalid_api_key"),
            ("Jamiras", "••••", "invalid_api_key"),
        ],
    )
    def test_save_refuses_malformed_input(self, service, settings, persister, username, key, reason):
        result = service.save_web_api(username, key)
        assert result["reason"] == reason
        assert settings == {}
        assert persister.saves == 0

    def test_clear(self, service, settings):
        _configure(settings)
        assert service.clear_web_api() == {"success": True}
        assert service.web_api_configured() is False

    async def test_verify_with_candidate_and_stored_key(self, service, settings, ra_web):
        assert (await service.verify_web_api("Jamiras", KEY))["success"] is True
        _configure(settings)
        assert (await service.verify_web_api("", "••••"))["success"] is True
        assert ra_web.calls[-1] == ("verify", "Jamiras", KEY)

    @pytest.mark.parametrize(
        ("status", "reason"), [(401, "auth_failed"), (404, "not_found"), (None, "server_unreachable")]
    )
    async def test_verify_failures(self, service, ra_web, status, reason):
        ra_web.verify_error = RaWebApiError(status, "x")
        result = await service.verify_web_api("Jamiras", KEY)
        assert result["reason"] == reason
        assert KEY not in result["message"]

    async def test_verify_refuses_malformed_before_any_request(self, service, ra_web):
        assert (await service.verify_web_api("Jamiras", "nope"))["reason"] == "invalid_api_key"
        assert (await service.verify_web_api("", KEY))["reason"] == "invalid_username"
        assert ra_web.calls == []

    def test_debug_log_never_carries_the_key(self, service, logs):
        service.save_web_api("Jamiras", KEY)
        assert all(KEY not in line for line in logs)


def _timeline_entry(achievement_id: int, game_id: int, date: str, hardcore: int = 0) -> dict[str, Any]:
    return {
        "Date": date,
        "HardcoreMode": hardcore,
        "AchievementID": achievement_id,
        "Title": f"A{achievement_id}",
        "Points": 5,
        "GameID": game_id,
        "GameTitle": "Sonic",
        "ConsoleName": "Genesis/Mega Drive",
    }


class TestTimeline:
    async def test_needs_a_key(self, service, ra_web):
        result = await service.get_unlock_timeline(30, False)
        assert result["reason"] == "no_web_api_key"
        assert ra_web.calls == []

    @pytest.mark.parametrize("days", [0, 7, "30", True, None])
    async def test_range_is_validated(self, service, settings, days):
        _configure(settings)
        assert (await service.get_unlock_timeline(days, False))["reason"] == "invalid_range"

    async def test_window_cache_and_force(self, service, settings, ra_web, clock):
        _configure(settings)
        ra_web.timeline = [_timeline_entry(1, 77, "2026-11-20 10:00:00"), _timeline_entry(2, 77, "2026-11-25 10:00:00")]

        result = await service.get_unlock_timeline(30, False)
        assert [e["achievement_id"] for e in result["entries"]] == [2, 1]
        now = int(NOW.timestamp())
        assert ra_web.calls == [("earned_between", "Jamiras", now - 30 * 86400, now)]

        await service.get_unlock_timeline(30, False)
        assert len(ra_web.calls) == 1
        await service.get_unlock_timeline(30, True)
        assert len(ra_web.calls) == 2
        clock.advance(11 * 60)
        await service.get_unlock_timeline(30, False)
        assert len(ra_web.calls) == 3

    async def test_ticks_pinned_goals_off(self, service, settings, ra_web):
        _configure(settings)
        service.pin_goal(1, _achievement(2))
        ra_web.timeline = [_timeline_entry(2, 77, "2026-11-25 10:00:00", hardcore=1)]
        await service.get_unlock_timeline(90, False)
        [goal] = service.get_journal(1)["goals"]
        assert goal["unlocked_at"] == "2026-11-25T10:00:00Z"
        assert goal["unlocked_hardcore"] is True

    @pytest.mark.parametrize(
        ("status", "reason"), [(401, "auth_failed"), (429, "rate_limited"), (None, "server_unreachable")]
    )
    async def test_failures(self, service, settings, ra_web, status, reason):
        _configure(settings)
        ra_web.error = RaWebApiError(status, "x")
        result = await service.get_unlock_timeline(365, False)
        assert result == {"success": False, "reason": reason, "message": result["message"]}

    async def test_saving_settings_drops_cached_answers(self, service, settings, ra_web):
        _configure(settings)
        await service.get_unlock_timeline(30, False)
        service.save_web_api("Jamiras", "••••")
        await service.get_unlock_timeline(30, False)
        assert len(ra_web.calls) == 2


def _game_payload(*earned: int, guide: str | None = None) -> dict[str, Any]:
    return {
        "GuideURL": guide,
        "Achievements": {str(a): {"ID": a, "DateEarnedHardcore": "2026-11-01 00:00:00"} for a in earned},
    }


class TestRefreshAndLinks:
    async def test_refresh_needs_a_key(self, service):
        assert (await service.refresh_goals())["reason"] == "no_web_api_key"

    async def test_refresh_ticks_off_and_skips_games_without_open_goals(self, service, settings, ra_web, uow):
        _configure(settings)
        service.pin_goal(1, _achievement(11))
        service.pin_goal(3, _achievement(31))
        service.record_goal_unlocks(3, [{"achievement_id": 31, "unlocked_at": "2026-01-01 00:00:00"}])
        ra_web.games[77] = _game_payload(11)

        result = await service.refresh_goals()
        assert result["success"] is True
        assert (result["refreshed"], result["failed"], result["changed"]) == (1, 0, 1)
        assert ra_web.calls == [("game", "Jamiras", 77)]
        assert result["open_count"] == 0

    async def test_refresh_counts_per_game_failures_but_stops_on_a_refused_key(self, service, settings, ra_web):
        _configure(settings)
        service.pin_goal(1, _achievement(11))
        service.pin_goal(3, _achievement(31))
        ra_web.game_errors[77] = RaWebApiError(500, "x")
        result = await service.refresh_goals()
        assert (result["refreshed"], result["failed"]) == (1, 1)

        ra_web.game_errors[77] = RaWebApiError(401, "x")
        assert (await service.refresh_goals())["reason"] == "auth_failed"

    async def test_refresh_is_capped(self, service, settings, ra_web, uow, clock):
        _configure(settings)
        with uow:
            for game_id in range(1000, 1000 + MAX_REFRESH_GAMES + 3):
                journal = RaGameJournal.opened(ra_game_id=game_id, game_title="G")
                journal.pin_goal(
                    AchievementGoal.pinned(achievement_id=1, title="t", description="", points=1, pinned_at="p")
                )
                uow.ra_game_journals.save(journal)
        await service.refresh_goals()
        assert len(ra_web.calls) == MAX_REFRESH_GAMES

    async def test_links_without_a_key(self, service, ra_web):
        result = await service.get_game_links(1)
        assert result == {
            "success": True,
            "game_url": "https://retroachievements.org/game/77",
            "guide_url": None,
            "web_api_configured": False,
        }
        assert ra_web.calls == []

    async def test_links_with_a_key_are_cached_and_only_safe_guides_pass(self, service, settings, ra_web):
        _configure(settings)
        ra_web.games[77] = _game_payload(guide="https://github.com/RetroAchievements/guides/wiki/Sonic")
        assert (await service.get_game_links(1))[
            "guide_url"
        ] == "https://github.com/RetroAchievements/guides/wiki/Sonic"
        await service.get_game_links(1)
        assert len(ra_web.calls) == 1

        ra_web.games[88] = _game_payload(guide="https://some-fan-site.example/guide")
        assert (await service.get_game_links(3))["guide_url"] is None

    async def test_link_lookup_failure_is_quiet(self, service, settings, ra_web):
        _configure(settings)
        ra_web.error = RaWebApiError(None, "x")
        result = await service.get_game_links(1)
        assert result["success"] is True
        assert result["guide_url"] is None

    async def test_links_bad_rom(self, service):
        assert (await service.get_game_links(2))["reason"] == "no_ra_id"


def test_never_holds_an_emulator_login_reader():
    fields = AchievementJournalServiceConfig.__dataclass_fields__
    assert "config_reader" not in fields
    assert all("RetroAchievementsConfigReader" not in str(f.type) for f in fields.values())


def _bridge_entry(achievement_id: int, game_id: int, date: str, badge: object = "/Badge/250336.png") -> dict[str, Any]:
    return _timeline_entry(achievement_id, game_id, date) | {"Description": f"Do {achievement_id}", "BadgeURL": badge}


def _seed_progress(
    uow: FakeUnitOfWork, progress: dict[int, tuple[int, int]], fetched_at: str | None = "2026-11-26T11:00:00Z"
):
    snapshot = {
        rom_id: RomAchievementProgress.observed(
            earned=earned, earned_hardcore=0, total=total, highest_award_kind=None, fetched_at=fetched_at or "x"
        )
        for rom_id, (earned, total) in progress.items()
    }
    with uow:
        uow.rom_achievement_progress.replace_all(snapshot)
        if fetched_at is not None:
            uow.kv_config.set(SNAPSHOT_FETCHED_AT_KEY, fetched_at)


class TestBridgeRecentUnlocks:
    async def test_needs_a_key(self, service, ra_web):
        assert (await service.get_recent_unlocks(5))["reason"] == "no_web_api_key"
        assert ra_web.calls == []

    @pytest.mark.parametrize("limit", [0, 51, -1, "5", 2.5, True, None])
    async def test_limit_is_validated_before_any_request(self, service, settings, ra_web, limit):
        _configure(settings)
        result = await service.get_recent_unlocks(limit)
        assert set(result) == {"success", "reason", "message"}
        assert result["reason"] == "invalid_argument"
        assert ra_web.calls == []

    async def test_shape_library_games_only_newest_first(self, service, settings, ra_web, uow):
        _configure(settings)
        with uow:
            uow.kv_config.set("platform_names", '{"genesis": "Sega Genesis"}')
        ra_web.timeline = [
            _bridge_entry(1, 77, "2026-11-20 10:00:00"),
            _bridge_entry(2, 999, "2026-11-25 10:00:00"),  # not in the library
            _bridge_entry(3, 88, "2026-11-24 10:00:00", badge="//evil.example/x.png"),
        ]
        result = await service.get_recent_unlocks(10)
        assert result == {
            "success": True,
            "items": [
                {
                    "rom_id": 3,
                    "app_id": None,
                    "game": "Streets of Rage",
                    "platform": "Sega Genesis",
                    "title": "A3",
                    "description": "Do 3",
                    "badge_url": None,
                    "unlocked_at": "2026-11-24T10:00:00Z",
                    "hardcore": False,
                },
                {
                    "rom_id": 1,
                    "app_id": 5000,
                    "game": "Sonic",
                    "platform": "Sega Genesis",
                    "title": "A1",
                    "description": "Do 1",
                    "badge_url": "https://media.retroachievements.org/Badge/250336.png",
                    "unlocked_at": "2026-11-20T10:00:00Z",
                    "hardcore": False,
                },
            ],
        }
        assert KEY not in repr(result)

    async def test_limit_cuts_and_a_full_short_window_reads_no_longer_one(self, service, settings, ra_web):
        _configure(settings)
        ra_web.timeline = [_bridge_entry(i, 77, f"2026-11-{10 + i} 10:00:00") for i in range(1, 6)]
        result = await service.get_recent_unlocks(2)
        assert [i["title"] for i in result["items"]] == ["A5", "A4"]
        assert len(ra_web.calls) == 1

    async def test_a_short_window_with_too_few_reads_the_year(self, service, settings, ra_web):
        _configure(settings)
        ra_web.timeline = [_bridge_entry(1, 77, "2026-11-20 10:00:00")]
        result = await service.get_recent_unlocks(5)
        assert len(result["items"]) == 1
        now = int(NOW.timestamp())
        assert [c[2] for c in ra_web.calls] == [now - 30 * 86400, now - 365 * 86400]

    @pytest.mark.parametrize(("status", "reason"), [(401, "auth_failed"), (None, "server_unreachable")])
    async def test_web_api_failure_is_the_failure_shape_without_the_key(
        self, service, settings, ra_web, status, reason
    ):
        _configure(settings)
        ra_web.error = RaWebApiError(status, "x")
        result = await service.get_recent_unlocks(5)
        assert set(result) == {"success", "reason", "message"}
        assert result["reason"] == reason
        assert KEY not in repr(result)

    async def test_logs_never_carry_the_key(self, service, settings, ra_web, logs, caplog):
        _configure(settings)
        ra_web.timeline = [_bridge_entry(1, 77, "2026-11-20 10:00:00")]
        with caplog.at_level(logging.DEBUG):
            await service.get_recent_unlocks(5)
        assert all(KEY not in line for line in logs)
        assert KEY not in caplog.text


def _game_progress(players: int, achievements: dict[int, tuple[int, int, str | None, str | None]]) -> dict[str, Any]:
    """An ``API_GetGameInfoAndUserProgress`` answer: id -> (awarded, awarded hardcore, earned, earned hardcore)."""
    return {
        "NumDistinctPlayers": players,
        "Achievements": {
            str(aid): {
                "ID": aid,
                "NumAwarded": awarded,
                "NumAwardedHardcore": awarded_hc,
                "DateEarned": earned,
                "DateEarnedHardcore": earned_hc,
            }
            for aid, (awarded, awarded_hc, earned, earned_hc) in achievements.items()
        },
    }


class TestBridgeLiveUnlocks:
    async def test_needs_a_key(self, service, ra_web):
        assert (await service.get_live_unlocks())["reason"] == "no_web_api_key"
        assert ra_web.calls == []

    async def test_shape_rarity_points_and_the_switch(self, service, settings, ra_web):
        _configure(settings)
        ra_web.timeline = [
            _bridge_entry(1, 77, "2026-11-26 11:58:00") | {"HardcoreMode": 1, "Points": 25},
            _bridge_entry(2, 999, "2026-11-26 11:59:00"),
        ]
        ra_web.games[77] = _game_progress(
            200, {1: (50, 8, "2026-11-26 11:58:00", "2026-11-26 11:58:00"), 4: (10, 1, None, None)}
        )
        result = await service.get_live_unlocks()
        assert result == {
            "success": True,
            "show_in_core": True,
            "items": [
                {
                    "achievement_id": 1,
                    "rom_id": 1,
                    "app_id": 5000,
                    "game": "Sonic",
                    "platform": "Genesis/Mega Drive",
                    "title": "A1",
                    "description": "Do 1",
                    "badge_url": "https://media.retroachievements.org/Badge/250336.png",
                    "unlocked_at": "2026-11-26T11:58:00Z",
                    "hardcore": True,
                    "points": 25,
                    "rarity": 4.0,
                    "mastered": False,
                }
            ],
        }
        now = int(NOW.timestamp())
        assert ra_web.calls[0] == ("earned_between", "Jamiras", now - 15 * 60, now)
        assert KEY not in repr(result)
        settings["ra_show_in_core"] = False
        assert (await service.get_live_unlocks())["show_in_core"] is True, "served from the five-second cache"

    async def test_five_second_cache_and_one_game_read_per_new_unlock(self, service, settings, ra_web, clock):
        _configure(settings)
        ra_web.timeline = [_bridge_entry(1, 77, "2026-11-26 11:58:00")]
        ra_web.games[77] = _game_progress(10, {1: (5, 0, "2026-11-26 11:58:00", None)})
        await service.get_live_unlocks()
        await service.get_live_unlocks()
        assert [c[0] for c in ra_web.calls] == ["earned_between", "game"]
        clock.advance(6)
        await service.get_live_unlocks()
        assert [c[0] for c in ra_web.calls] == ["earned_between", "game", "earned_between"], (
            "no new unlock: no game read"
        )
        clock.advance(6)
        ra_web.timeline = [_bridge_entry(2, 77, "2026-11-26 12:00:00"), *ra_web.timeline]
        await service.get_live_unlocks()
        assert [c[0] for c in ra_web.calls][-2:] == ["earned_between", "game"]

    async def test_the_unlock_that_finishes_the_set_is_the_mastery(self, service, settings, ra_web):
        _configure(settings)
        ra_web.timeline = [
            _bridge_entry(2, 77, "2026-11-26 11:59:00") | {"HardcoreMode": 1},
            _bridge_entry(1, 77, "2026-11-26 11:58:00") | {"HardcoreMode": 1},
        ]
        ra_web.games[77] = _game_progress(
            10,
            {
                1: (5, 5, "2026-11-26 11:58:00", "2026-11-26 11:58:00"),
                2: (1, 1, "2026-11-26 11:59:00", "2026-11-26 11:59:00"),
            },
        )
        items = (await service.get_live_unlocks())["items"]
        assert [(i["achievement_id"], i["mastered"]) for i in items] == [(2, True), (1, False)]

    async def test_a_failed_game_read_leaves_rarity_unknown(self, service, settings, ra_web):
        _configure(settings)
        ra_web.timeline = [_bridge_entry(1, 77, "2026-11-26 11:58:00")]
        ra_web.game_errors[77] = RaWebApiError(429, "x")
        items = (await service.get_live_unlocks())["items"]
        assert items[0]["rarity"] is None
        assert items[0]["mastered"] is False

    async def test_timeline_failure_is_the_failure_shape(self, service, settings, ra_web):
        _configure(settings)
        ra_web.error = RaWebApiError(401, "x")
        result = await service.get_live_unlocks()
        assert set(result) == {"success", "reason", "message"}
        assert result["reason"] == "auth_failed"


class TestBridgeClosestToComplete:
    def test_no_snapshot_yet(self, service):
        result = service.get_closest_to_complete(5)
        assert result == {"success": False, "reason": "no_snapshot", "message": result["message"]}

    @pytest.mark.parametrize("limit", [0, 51, "3", None, True])
    def test_limit_is_validated(self, service, limit):
        assert service.get_closest_to_complete(limit)["reason"] == "invalid_argument"

    def test_order_excludes_zero_and_complete_and_prefers_the_steam_version(self, service, uow, settings):
        _configure(settings)
        _seed_rom(uow, 4, ra_id=77, name="Sonic (Rev 1)", app_id=None)  # sibling of rom 1, not in Steam
        _seed_rom(uow, 5, ra_id=55, name="Ecco", app_id=5005)
        _seed_rom(uow, 6, ra_id=66, name="Golden Axe", app_id=5006)
        _seed_progress(uow, {1: (3, 12), 4: (3, 12), 3: (9, 10), 5: (0, 20), 6: (40, 40)})
        result = service.get_closest_to_complete(10)
        assert result == {
            "success": True,
            "fetched_at": "2026-11-26T11:00:00Z",
            "items": [
                {
                    "rom_id": 3,
                    "app_id": None,
                    "game": "Streets of Rage",
                    "platform": "genesis",
                    "earned": 9,
                    "total": 10,
                    "percent": 90.0,
                },
                {
                    "rom_id": 1,
                    "app_id": 5000,
                    "game": "Sonic",
                    "platform": "genesis",
                    "earned": 3,
                    "total": 12,
                    "percent": 25.0,
                },
            ],
        }
        assert KEY not in repr(result)
        assert len(service.get_closest_to_complete(1)["items"]) == 1

    def test_needs_no_web_api_key(self, service, uow, ra_web):
        _seed_progress(uow, {1: (1, 3)})
        result = service.get_closest_to_complete(5)
        assert result["items"][0]["percent"] == 33.3
        assert ra_web.calls == []
