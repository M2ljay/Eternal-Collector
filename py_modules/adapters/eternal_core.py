"""Is Eternal Core installed for this Windows user? (Core installs and updates The Collector.)

Core's installer writes a per-user uninstall key named after its internal
identifier, ``Playhub``, with the publisher ``Eternal`` (``EternalRelease.MakerName``
in M2ljay/Eternal-Core). Where that key is present, Core is the plugin's updater
and the plugin's own self-update channel stays off. Standard library only.
"""

from __future__ import annotations

import sys

CORE_UNINSTALL_KEY = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Playhub"
CORE_PUBLISHER = "Eternal"


def core_manages_updates() -> bool:
    """True when Eternal Core is installed for this Windows user; ``False`` elsewhere or on any error."""
    if sys.platform != "win32":
        return False
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, CORE_UNINSTALL_KEY) as key:
            publisher, _kind = winreg.QueryValueEx(key, "Publisher")
    except OSError:
        return False
    return str(publisher or "").strip() == CORE_PUBLISHER
