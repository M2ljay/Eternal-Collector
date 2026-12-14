import pytest

from domain.platform_families import (
    CONSOLE_FAMILIES,
    decode_platform_families,
    is_console_family,
    is_platform_slug,
    with_platform_family,
)


class TestVocabulary:
    def test_the_families_in_cores_library_tab_order(self):
        assert CONSOLE_FAMILIES == ("playstation", "nintendo", "sega", "xbox", "retro")

    @pytest.mark.parametrize("slug", ["psx", "ps2-custom", "genesis-slash-megadrive", "turbografx16--1", "a.b_c"])
    def test_accepts_romm_slugs(self, slug):
        assert is_platform_slug(slug)

    @pytest.mark.parametrize("slug", ["", "PSX", "has space", "-lead", "../up", "a" * 65, None, 3])
    def test_refuses_anything_else(self, slug):
        assert not is_platform_slug(slug)

    def test_families(self):
        assert is_console_family("sega")
        assert not is_console_family("Sega")
        assert not is_console_family(None)


class TestDecode:
    def test_anything_but_a_mapping_is_empty(self):
        assert decode_platform_families(None) == {}
        assert decode_platform_families(["psx"]) == {}

    def test_keeps_only_well_formed_entries(self):
        assert decode_platform_families({"ok": "sega", "BAD": "sega", "x": "atari", 3: "xbox"}) == {"ok": "sega"}


class TestWith:
    def test_adds_replaces_and_clears(self):
        assert with_platform_family(None, "a", "sega") == {"a": "sega"}
        assert with_platform_family({"a": "sega"}, "a", "xbox") == {"a": "xbox"}
        assert with_platform_family({"a": "sega", "b": "retro"}, "a", "") == {"b": "retro"}

    def test_never_mutates_the_stored_value(self):
        stored = {"a": "sega"}
        with_platform_family(stored, "b", "xbox")
        assert stored == {"a": "sega"}
