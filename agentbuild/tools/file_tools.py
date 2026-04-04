"""File system tools for the agent. Designed to be bound to any LangChain/LangGraph model with tool calling.

All tools are pure functions where possible for easy testing + reusability.
"""

from __future__ import annotations

from pathlib import Path
from typing import Optional

from langchain_core.tools import tool

from agentbuild.core.workspace import Workspace


# Global workspace reference. Set by the session/agent at runtime.
# This keeps tools simple callables while still being workspace-aware.
_workspace: Optional[Workspace] = None


def set_workspace(ws: Workspace) -> None:
    """Bind the active workspace to the tools module. Called by CodingAgent/Session."""
    global _workspace
    _workspace = ws


def _require_workspace() -> Workspace:
    if _workspace is None:
        raise RuntimeError("Workspace not configured for tools. Call set_workspace() first.")
    return _workspace


@tool("list_files", return_direct=False)
def list_files(path: str = ".") -> str:
    """List files and directories in the project (or given relative path).

    Respects .gitignore and default ignore rules.
    Use this to explore the codebase structure.
    """
    ws = _require_workspace()
    try:
        p = Path(path)
        files = ws.list_files(relative_to=ws.root / p if path != "." else None)
        if not files:
            return "No files found (or directory empty/ignored)."
        # Limit output size
        shown = files[:80]
        tree = "\n".join(str(f) for f in shown)
        if len(files) > 80:
            tree += f"\n... ({len(files) - 80} more)"
        return f"Files under {path}:\n{tree}"
    except Exception as e:
        return f"Error listing files: {e}"


@tool("read_file", return_direct=False)
def read_file(path: str, start_line: Optional[int] = None, end_line: Optional[int] = None) -> str:
    """Read the contents of a file.

    For large files, use start_line and end_line (1-indexed) to read specific ranges.
    This is the primary way to inspect source code.
    """
    ws = _require_workspace()
    try:
        content = ws.read_file(path)
        if start_line or end_line:
            lines = content.splitlines(keepends=False)
            s = (start_line or 1) - 1
            e = end_line or len(lines)
            content = "\n".join(lines[s:e])
            return f"``` {path} (lines {start_line or 1}-{e})\n{content}\n```"
        return f"``` {path}\n{content}\n```"
    except Exception as e:
        return f"Error reading {path}: {e}"


@tool("write_file", return_direct=False)
def write_file(path: str, content: str) -> str:
    """Write or overwrite a file with the given content.

    IMPORTANT: This replaces the entire file. Prefer edit_file for small targeted changes.
    The calling agent/user should be careful with large writes.
    """
    ws = _require_workspace()
    return ws.write_file(path, content)


@tool("edit_file", return_direct=False)
def edit_file(path: str, old_string: str, new_string: str) -> str:
    """Perform a precise edit by replacing the first occurrence of old_string with new_string.

    old_string must be an exact contiguous match. Make old_string unique enough.
    This is the preferred way for making targeted code changes.
    """
    ws = _require_workspace()
    return ws.edit_file(path, old_string, new_string)


@tool("grep", return_direct=False)
def grep(query: str, glob: str = "*") -> str:
    """Search file contents across the project for a string (case-insensitive).

    Returns matching lines with file:line: content.
    """
    ws = _require_workspace()
    matches = ws.search(query, file_glob=glob)
    if not matches:
        return f"No matches for '{query}'"
    return "\n".join(matches[:100])


@tool("project_tree", return_direct=False)
def project_tree(max_depth: int = 2) -> str:
    """Return a directory tree of the project (useful for orientation)."""
    ws = _require_workspace()
    return ws.tree(max_depth=max_depth)


# Collect all for easy binding
FILE_TOOLS = [list_files, read_file, write_file, edit_file, grep, project_tree]
