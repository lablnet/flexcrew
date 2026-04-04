"""Additional filesystem tools: mkdir, delete, rename/move, file info."""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import Optional

from langchain_core.tools import tool

from agentbuild.core.workspace import Workspace


_workspace: Optional[Workspace] = None


def set_workspace(ws: Workspace) -> None:
    global _workspace
    _workspace = ws


def _ws() -> Workspace:
    if _workspace is None:
        raise RuntimeError("Workspace not set")
    return _workspace


@tool("create_directory", return_direct=False)
def create_directory(path: str) -> str:
    """Create a directory (and parents if needed)."""
    ws = _ws()
    full = ws._resolve(path)
    if ws._is_ignored(full):
        return f"[ERROR] Refusing to create directory in ignored path: {path}"
    try:
        full.mkdir(parents=True, exist_ok=True)
        return f"[OK] Created directory: {ws.relative(full)}"
    except Exception as e:
        return f"[ERROR] mkdir failed: {e}"


@tool("delete_path", return_direct=False)
def delete_path(path: str, recursive: bool = False) -> str:
    """Delete a file or directory.

    Set recursive=True only for directories you are sure about.
    The UI layer usually confirms before calling this.
    """
    ws = _ws()
    full = ws._resolve(path)
    if not full.exists():
        return f"[ERROR] Path does not exist: {path}"
    if ws._is_ignored(full):
        return f"[ERROR] Refusing to delete ignored path: {path}"
    try:
        if full.is_dir():
            if recursive:
                shutil.rmtree(full)
            else:
                full.rmdir()
        else:
            full.unlink()
        return f"[OK] Deleted: {path}"
    except Exception as e:
        return f"[ERROR] Delete failed: {e}"


@tool("move_path", return_direct=False)
def move_path(src: str, dst: str) -> str:
    """Move or rename a file or directory."""
    ws = _ws()
    full_src = ws._resolve(src)
    full_dst = ws._resolve(dst)

    if not full_src.exists():
        return f"[ERROR] Source does not exist: {src}"
    if ws._is_ignored(full_src) or ws._is_ignored(full_dst):
        return "[ERROR] Cannot move to/from ignored paths"

    try:
        full_dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(full_src), str(full_dst))
        return f"[OK] Moved {src} -> {dst}"
    except Exception as e:
        return f"[ERROR] Move failed: {e}"


@tool("file_info", return_direct=False)
def file_info(path: str) -> str:
    """Return metadata about a file or directory."""
    ws = _ws()
    full = ws._resolve(path)
    if not full.exists():
        return f"[ERROR] Not found: {path}"
    try:
        st = full.stat()
        kind = "dir" if full.is_dir() else "file"
        size = st.st_size
        return f"{ws.relative(full)} | {kind} | {size} bytes | modified: {st.st_mtime}"
    except Exception as e:
        return f"[ERROR] {e}"


FS_TOOLS = [create_directory, delete_path, move_path, file_info]
