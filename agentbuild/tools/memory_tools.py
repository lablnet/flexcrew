"""Project-level memory and instructions.

Claude Code uses CLAUDE.md / similar.
Grok Build / this project should support AGENT.md, CLAUDE.md, .agentbuild/instructions.md etc.
"""

from __future__ import annotations

from pathlib import Path
from typing import Optional

from langchain_core.tools import tool

from agentbuild.core.workspace import Workspace


_workspace: Optional[Workspace] = None

MEMORY_FILENAMES = [
    "AGENT.md",
    "AGENTS.md",
    "CLAUDE.md",
    "CLAUDE.local.md",
    ".agentbuild/instructions.md",
    ".agentbuild/memory.md",
    "AGENTBUILD.md",
]


def set_workspace(ws: Workspace) -> None:
    global _workspace
    _workspace = ws


def _ws() -> Workspace:
    if _workspace is None:
        raise RuntimeError("Workspace required")
    return _workspace


def load_project_memory(workspace: Optional[Workspace] = None) -> str:
    """Load the first existing project memory/instruction file."""
    ws = workspace or _ws()
    for name in MEMORY_FILENAMES:
        p = ws.root / name
        if p.exists() and p.is_file():
            try:
                content = p.read_text(encoding="utf-8")
                return f"# Project Memory ({name})\n\n{content}"
            except Exception:
                pass
    return ""


@tool("read_project_memory", return_direct=False)
def read_project_memory() -> str:
    """Read the project's persistent instructions / memory (CLAUDE.md style)."""
    mem = load_project_memory()
    if not mem:
        return "No project memory file found (AGENT.md, CLAUDE.md, etc)."
    return mem


@tool("write_project_memory", return_direct=False)
def write_project_memory(content: str, filename: str = "AGENT.md") -> str:
    """Write or update the main project memory file.

    Use this when the user wants to save long-term project guidelines.
    """
    ws = _ws()
    if filename not in MEMORY_FILENAMES and not filename.startswith(".agentbuild/"):
        filename = "AGENT.md"
    target = ws.root / filename
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")
    return f"[OK] Updated project memory: {filename}"


MEMORY_TOOLS = [read_project_memory, write_project_memory]
