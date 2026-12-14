"""The user's console-family choices for RomM platforms: the vocabulary and the stored map.

The console family a platform belongs to (PlayStation, Nintendo, Sega, Xbox, Retro) is
decided by the frontend from the platform slug, with the same mapping as Core's Library
tabs (``src/theme/coreTokens.ts``). A RomM platform whose slug that mapping does not know
lands in Retro; the user can pick its family instead, and the pick is stored in
``settings.json`` under :data:`PLATFORM_FAMILIES_SETTING` as ``{slug: family}``. Pure — no
I/O; reading and writing the setting stays in the services.
"""

from __future__ import annotations

import re
from typing import Final

PLATFORM_FAMILIES_SETTING: Final = "platform_families"

CONSOLE_FAMILIES: Final[tuple[str, ...]] = ("playstation", "nintendo", "sega", "xbox", "retro")
"""The families a platform can be put in, in Core's Library-tab order."""

_SLUG_RE: Final = re.compile(r"^[a-z0-9][a-z0-9_.-]{0,63}$")


def is_platform_slug(value: object) -> bool:
    """Whether *value* has the shape of a RomM platform slug (lowercase, at most 64 characters)."""
    return isinstance(value, str) and _SLUG_RE.match(value) is not None


def is_console_family(value: object) -> bool:
    """Whether *value* is one of :data:`CONSOLE_FAMILIES`."""
    return isinstance(value, str) and value in CONSOLE_FAMILIES


def decode_platform_families(raw: object) -> dict[str, str]:
    """The stored ``{slug: family}`` map, keeping only well-formed entries.

    Anything that is not a mapping answers ``{}``; an entry with a malformed slug or an
    unknown family is dropped rather than handed to the frontend.
    """
    if not isinstance(raw, dict):
        return {}
    return {
        str(slug): str(family) for slug, family in raw.items() if is_platform_slug(slug) and is_console_family(family)
    }


def with_platform_family(current: object, slug: str, family: str) -> dict[str, str]:
    """*current* with *slug* put in *family*; an empty *family* clears the user's choice."""
    families = decode_platform_families(current)
    if family:
        families[slug] = family
    else:
        families.pop(slug, None)
    return families
