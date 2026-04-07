"""Archive state management.

Stores archived chat IDs in a JSON file under the plugin's data directory.
Each archived chat also saves its display metadata so the sidebar can
render it without loading the full context.
"""

import json
import os
import time
from typing import Any

from helpers import files
from helpers import persist_chat

# Storage location inside usr/ so it survives plugin updates
_DATA_DIR = files.get_abs_path("usr", "archive_chat_data")
ARCHIVE_FILE = os.path.join(_DATA_DIR, "archived.json")


def _read_archive() -> dict[str, Any]:
    """Return the full archive mapping {ctxid: metadata}."""
    if not os.path.exists(ARCHIVE_FILE):
        return {}
    try:
        with open(ARCHIVE_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def _write_archive(data: dict[str, Any]) -> None:
    os.makedirs(_DATA_DIR, exist_ok=True)
    with open(ARCHIVE_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def is_archived(ctxid: str) -> bool:
    return ctxid in _read_archive()


def get_archived_ids() -> set[str]:
    return set(_read_archive().keys())


def list_archived() -> list[dict[str, Any]]:
    """Return archived entries sorted by archive time (newest first)."""
    archive = _read_archive()
    entries = []
    for ctxid, meta in archive.items():
        entry = {"id": ctxid}
        entry.update(meta)
        entries.append(entry)
    entries.sort(key=lambda e: e.get("archived_at", 0), reverse=True)
    return entries


def archive_chat(ctxid: str, name: str = "", project: dict | None = None) -> None:
    """Mark a chat as archived, storing display metadata."""
    data = _read_archive()
    data[ctxid] = {
        "name": name,
        "project": project,
        "archived_at": time.time(),
    }
    _write_archive(data)


def unarchive_chat(ctxid: str) -> None:
    """Remove a chat from the archive list."""
    data = _read_archive()
    data.pop(ctxid, None)
    _write_archive(data)


def remove_archived(ctxid: str) -> None:
    """Remove an archived chat from the archive list (before permanent delete)."""
    unarchive_chat(ctxid)


def chat_folder_exists(ctxid: str) -> bool:
    """Check if the chat folder still exists on disk."""
    folder = persist_chat.get_chat_folder_path(ctxid)
    return os.path.isdir(folder)
