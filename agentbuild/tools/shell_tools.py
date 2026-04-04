"""Shell execution tool with safety hooks.

In production-grade clones of Claude Code, you typically:
- Show the command to the user
- Require explicit approval unless configured otherwise
"""

from __future__ import annotations

import subprocess
from typing import Optional

from langchain_core.tools import tool

from agentbuild.core.workspace import Workspace


_workspace: Optional[Workspace] = None


def set_workspace(ws: Workspace) -> None:
    global _workspace
    _workspace = ws


def _require_workspace() -> Workspace:
    if _workspace is None:
        raise RuntimeError("Workspace not set for shell tools")
    return _workspace


@tool("run_shell", return_direct=False)
def run_shell(command: str, timeout: int = 30) -> str:
    """Execute a shell command in the project directory.

    Use with great care. The system may ask the human for confirmation before running.
    Limit to read-only commands when possible (ls, cat, pytest, etc).
    Dangerous commands (rm -rf, etc) should be avoided or heavily confirmed.
    """
    ws = _require_workspace()
    try:
        result = subprocess.run(
            command,
            shell=True,
            cwd=ws.root,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        out = result.stdout or ""
        err = result.stderr or ""
        exit_code = result.returncode
        return (
            f"Exit: {exit_code}\n"
            f"STDOUT:\n{out[:8000]}\n"
            + (f"STDERR:\n{err[:4000]}" if err else "")
        )
    except subprocess.TimeoutExpired:
        return f"[TIMEOUT] Command exceeded {timeout}s"
    except Exception as e:
        return f"[ERROR] Shell execution failed: {e}"


SHELL_TOOLS = [run_shell]
