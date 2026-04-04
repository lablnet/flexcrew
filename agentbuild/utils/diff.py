"""Utilities for generating and applying diffs. Critical for good edit UX."""

from __future__ import annotations

import difflib
from pathlib import Path
from typing import Optional, Tuple


def unified_diff(
    old: str,
    new: str,
    fromfile: str = "before",
    tofile: str = "after",
    n: int = 3,
) -> str:
    """Generate a unified diff string."""
    old_lines = old.splitlines(keepends=True)
    new_lines = new.splitlines(keepends=True)
    diff = difflib.unified_diff(old_lines, new_lines, fromfile=fromfile, tofile=tofile, n=n)
    return "".join(diff)


def apply_unified_patch(original: str, patch: str) -> Tuple[str, bool]:
    """Very naive patch applier. For robust use we recommend edit_file with exact strings.

    Returns (new_content, success).
    This is a best-effort helper; prefer the agent's edit_file for precision.
    """
    # This is intentionally simple. In practice the agent should use edit_file.
    # We can parse simple --- +++ @@ hunks but it's error-prone.
    # For now, return original + warning.
    return original, False


def preview_edit(old_content: str, new_content: str, path: str) -> str:
    """Return a nicely formatted diff preview."""
    if old_content == new_content:
        return "[no changes]"
    diff = unified_diff(old_content, new_content, fromfile=f"a/{path}", tofile=f"b/{path}")
    return diff or "[no visible diff]"
