"""Shell execution tool with safety hooks.

In production-grade clones of Claude Code, you typically:
- Show the command to the user
- Require explicit approval unless configured otherwise
"""

from __future__ import annotations

import subprocess
from typing import Callable, Optional, Tuple

from langchain_core.tools import tool

from agentbuild.core.workspace import Workspace


_workspace: Optional[Workspace] = None

# Optional approval handler: (tool_type: str, command: str) -> (approved: bool, message: str)
_approval_handler: Optional[Callable[[str, str], Tuple[bool, str]]] = None

def set_approval_handler(handler: Optional[Callable[[str, str], Tuple[bool, str]]]):
    global _approval_handler
    _approval_handler = handler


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

    The exact command will be shown to the user.
    If auto-approval is off, the user will be asked to approve before the command runs.
    """
    ws = _require_workspace()

    # Approval check (if a handler is registered)
    if _approval_handler is not None:
        try:
            approved, message = _approval_handler("shell", command)
            if not approved:
                return f"[DENIED BY USER] {message or 'Shell command execution was denied.'}"
        except Exception as e:
            return f"[APPROVAL CHECK FAILED] {e}"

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

        # Always include the command that was actually executed for transparency
        header = f"Command: {command}\nExit: {exit_code}\n"
        return (
            header +
            f"STDOUT:\n{out[:8000]}\n"
            + (f"STDERR:\n{err[:4000]}" if err else "")
        )
    except subprocess.TimeoutExpired:
        return f"[TIMEOUT] Command exceeded {timeout}s"
    except Exception as e:
        return f"[ERROR] Shell execution failed: {e}"


SHELL_TOOLS = [run_shell]
