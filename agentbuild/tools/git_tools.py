"""Git integration tools. Extremely useful for coding agents (like Aider and Claude Code)."""

from __future__ import annotations

import subprocess
from typing import Optional

from langchain_core.tools import tool

from agentbuild.core.workspace import Workspace


_workspace: Optional[Workspace] = None


def set_workspace(ws: Workspace) -> None:
    global _workspace
    _workspace = ws


def _ws() -> Workspace:
    if _workspace is None:
        raise RuntimeError("Workspace not configured")
    return _workspace


def _run_git(args: list[str], timeout: int = 15) -> str:
    ws = _ws()
    try:
        res = subprocess.run(
            ["git"] + args,
            cwd=ws.root,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        out = (res.stdout or "") + (res.stderr or "")
        return out.strip() or f"(git {' '.join(args)} exited {res.returncode})"
    except FileNotFoundError:
        return "[ERROR] git is not installed or not in PATH"
    except subprocess.TimeoutExpired:
        return "[ERROR] git command timed out"
    except Exception as e:
        return f"[ERROR] git failed: {e}"


@tool("git_status", return_direct=False)
def git_status() -> str:
    """Show `git status` for the current project."""
    return _run_git(["status", "--short", "--branch"])


@tool("git_diff", return_direct=False)
def git_diff(path: str = "") -> str:
    """Show unstaged changes. Optionally for a specific file or directory."""
    args = ["diff"]
    if path:
        args.append(path)
    return _run_git(args)


@tool("git_diff_staged", return_direct=False)
def git_diff_staged() -> str:
    """Show staged changes."""
    return _run_git(["diff", "--cached"])


@tool("git_log", return_direct=False)
def git_log(n: int = 10) -> str:
    """Show recent git commits."""
    return _run_git(["log", f"-{max(1, min(n, 50))}", "--oneline", "--decorate"])


@tool("git_add", return_direct=False)
def git_add(paths: str) -> str:
    """Stage files for commit. paths can be space or comma separated, or '.' """
    items = [p.strip() for p in paths.replace(",", " ").split() if p.strip()]
    if not items:
        items = ["."]
    return _run_git(["add"] + items)


@tool("git_commit", return_direct=False)
def git_commit(message: str) -> str:
    """Create a commit with the given message (only staged changes)."""
    if not message or len(message) < 3:
        return "[ERROR] Commit message too short"
    return _run_git(["commit", "-m", message])


GIT_TOOLS = [git_status, git_diff, git_diff_staged, git_log, git_add, git_commit]
