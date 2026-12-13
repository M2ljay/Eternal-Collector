"""Tests for ``domain.ra_popups``: only the pop-up and sound switches change, ambiguous layouts are refused."""

from __future__ import annotations

import pytest

from domain.ra_popups import RETROARCH_POPUP_KEYS, popup_backup_name, popup_text, set_values

RA_CFG = 'video_fullscreen = "true"\ncheevos_enable = "true"\ncheevos_hardcore_mode_enable = "true"\n'
RA_CFG += 'cheevos_visibility_unlock = "true"\ncheevos_token = "tok"\n'


class TestRetroArch:
    def test_mutes_every_switch_and_leaves_tracking_hardcore_and_login(self):
        out = popup_text("retroarch", RA_CFG, True)
        assert out is not None
        lines = out.splitlines()
        assert lines[:3] == RA_CFG.splitlines()[:3], "cheevos_enable and hardcore untouched"
        assert 'cheevos_token = "tok"' in lines
        for key in RETROARCH_POPUP_KEYS:
            assert f'{key} = "false"' in lines
        assert lines.count('cheevos_visibility_unlock = "false"') == 1

    def test_restores_and_is_idempotent(self):
        muted = popup_text("retroarch", RA_CFG, True)
        assert popup_text("retroarch", muted, True) == muted
        restored = popup_text("retroarch", muted, False)
        assert all(f'{key} = "true"' in restored.splitlines() for key in RETROARCH_POPUP_KEYS)

    def test_repeated_key_is_refused(self):
        assert popup_text("retroarch", RA_CFG + 'cheevos_visibility_unlock = "true"\n', True) is None


class TestIni:
    def test_pcsx2_keeps_enabled_and_challenge_mode_and_crlf(self):
        text = (
            "[UI]\r\nTheme = x\r\n[Achievements]\r\nEnabled = true\r\nChallengeMode = true\r\n"
            "Notifications = true\r\n\r\n[Folders]\r\nA = b\r\n"
        )
        out = popup_text("pcsx2", text, True)
        assert out == (
            "[UI]\r\nTheme = x\r\n[Achievements]\r\nEnabled = true\r\nChallengeMode = true\r\nNotifications = false\r\n"
            "SoundEffects = false\r\n\r\n[Folders]\r\nA = b\r\n"
        )

    def test_duckstation_writes_its_cheevos_section(self):
        out = popup_text("duckstation", "[Main]\nX = 1\n[Cheevos]\nEnabled = true\nToken = t\n", True)
        assert (
            out == "[Main]\nX = 1\n[Cheevos]\nEnabled = true\nToken = t\nNotifications = false\nSoundEffects = false\n"
        )

    def test_dolphin_adds_the_section_when_missing(self):
        assert popup_text("dolphin", "[General]\nA = 1\n", True) == (
            "[General]\nA = 1\n\n[Achievements]\nShowAchievementNotifications = False\n"
        )

    def test_repeated_section_or_key_is_refused(self):
        assert popup_text("pcsx2", "[Achievements]\nA = 1\n[Achievements]\nB = 2\n", True) is None
        assert popup_text("pcsx2", "[Achievements]\nNotifications = true\nnotifications = true\n", True) is None

    def test_unknown_emulator(self):
        assert popup_text("ppsspp", "[Achievements]\n", True) is None

    def test_keys_match_without_case_and_keep_their_spelling(self):
        assert set_values("[S]\nnotifications=true\n", "S", {"Notifications": "false"}) == "[S]\nnotifications=false\n"

    def test_a_file_without_a_final_newline_stays_without_one(self):
        assert set_values("[S]\nA = 1", "S", {"A": "2"}) == "[S]\nA = 2"


@pytest.mark.parametrize(("stamp", "name"), [("2026-12-13T20:00:00Z", ".romm-backup/ra-popups/2026-12-13T20-00-00Z")])
def test_backup_name_is_a_plain_folder(stamp, name):
    assert popup_backup_name(stamp) == name
