"""Tools for proposing and applying patches/diffs.

Gives the agent more power to do complex edits safely.
"""

from __future__ import annotations

from typing import Optional

from langchain_core.tools import tool

from agentbuild.core.workspace import Workspace
from agentbuild.utils.diff import preview_edit

_workspace: Optional[Workspace] = None


def set_workspace(ws: Workspace) -> None:
    global _workspace
    _workspace = ws


def _ws() -> Workspace:
    if _workspace is None:
        raise RuntimeError("Workspace not set for patch tools")
    return _workspace


@tool("propose_edit", return_direct=False)
def propose_edit(path: str, new_content: str) -> str:
    """Propose a full-file replacement and return a unified diff for review.

    The agent should call this BEFORE writing if the change is large or risky.
    The UI can then show the diff and ask for approval.
    """
    ws = _ws()
    original = ws.read_file(path)
    if original.startswith("[ERROR]"):
        # If file doesn't exist, this is effectively "create"
        original = ""
    diff = preview_edit(original, new_content, path)
    return f"Proposed edit for {path}:\n\n```diff\n{diff}\n```"


@tool("apply_proposed_edit", return_direct=False)
def apply_proposed_edit(path: str, new_content: str) -> str:
    """Apply a full replacement after the diff was reviewed (or in auto-approve mode).

    Prefer edit_file for small changes when possible.
    """
    ws = _ws()
    return ws.write_file(path, new_content)


@tool("apply_search_replace", return_direct=False)
def apply_search_replace(path: str, old_string: str, new_string: str) -> str:
    """Precise search-and-replace. Same semantics as edit_file.
    Use this (or edit_file) for small targeted changes. Prefer propose_edit first for large/risky edits.
    """
    ws = _ws()
    return ws.edit_file(path, old_string, new_string)


PATCH_TOOLS = [propose_edit, apply_proposed_edit, apply_search_replace]
