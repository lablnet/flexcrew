"""Workspace abstraction: logical access to the project files with gitignore awareness and safe ops.

Designed for reuse across UIs, agents, and tools.
"""

from __future__ import annotations

import fnmatch
import os
from pathlib import Path
from typing import List, Optional, Set

from rich.console import Console

from agentbuild.utils.diff import unified_diff

console = Console()


class Workspace:
    """Represents the user's project directory with safe file operations."""

    def __init__(
        self,
        root: Path | str,
        respect_gitignore: bool = True,
        extra_ignores: Optional[List[str]] = None,
    ) -> None:
        if isinstance(root, str):
            root = Path(root)
        self.root = root.resolve()
        self.respect_gitignore = respect_gitignore
        self._ignore_patterns: Set[str] = set(extra_ignores or [])

        if respect_gitignore:
            self._load_gitignore()

    def _load_gitignore(self) -> None:
        gitignore = self.root / ".gitignore"
        if gitignore.exists():
            try:
                for line in gitignore.read_text(encoding="utf-8", errors="ignore").splitlines():
                    line = line.strip()
                    if line and not line.startswith("#"):
                        self._ignore_patterns.add(line)
            except Exception:
                pass  # non-fatal

        # Sensible defaults
        defaults = {
            "__pycache__/", "*.py[cod]", ".git/", ".venv/", "node_modules/", "dist/", "build/",
            "*.egg-info/", ".DS_Store", "*.pyc", ".env", ".env.local",
            ".idea/", ".vscode/", "*.swp", "*.swo",
        }
        self._ignore_patterns.update(defaults)

    def _is_ignored(self, path: Path) -> bool:
        try:
            rel = path.relative_to(self.root)
        except ValueError:
            return True  # outside workspace

        rel_str = str(rel)
        name = path.name

        for pattern in self._ignore_patterns:
            if fnmatch.fnmatch(rel_str, pattern) or fnmatch.fnmatch(name, pattern):
                return True
            # Handle directory patterns like "dir/"
            if pattern.endswith("/") and rel_str.startswith(pattern.rstrip("/")):
                return True
            # Common recursive
            if "**/" in pattern or pattern.startswith("**"):
                if fnmatch.fnmatch(rel_str, pattern) or fnmatch.fnmatch(f"**/{rel_str}", pattern):
                    return True
        return False

    def list_files(
        self,
        relative_to: Optional[Path] = None,
        include_hidden: bool = False,
        max_depth: Optional[int] = None,
    ) -> List[Path]:
        """Return a list of non-ignored files under the workspace (or subdir)."""
        start = (relative_to or self.root).resolve()
        if not start.is_dir():
            return []

        results: List[Path] = []
        for dirpath, dirnames, filenames in os.walk(start):
            dir_path = Path(dirpath)

            # prune ignored dirs early
            dirnames[:] = [
                d for d in dirnames
                if not self._is_ignored(dir_path / d) and (include_hidden or not d.startswith("."))
            ]

            depth = len(dir_path.relative_to(start).parts)
            if max_depth is not None and depth > max_depth:
                dirnames[:] = []
                continue

            for fname in filenames:
                if not include_hidden and fname.startswith("."):
                    continue
                fpath = dir_path / fname
                if not self._is_ignored(fpath):
                    results.append(fpath)

        # sort for determinism
        results.sort()
        return [p.relative_to(self.root) for p in results]

    def tree(self, max_depth: int = 3) -> str:
        """Return a simple textual tree representation."""
        lines: List[str] = [str(self.root.name) + "/"]
        for dirpath, dirnames, filenames in os.walk(self.root):
            rel = Path(dirpath).relative_to(self.root)
            depth = len(rel.parts)
            if depth > max_depth:
                dirnames[:] = []
                continue

            # filter
            dirnames[:] = [d for d in dirnames if not self._is_ignored(Path(dirpath) / d)]
            filenames = [f for f in filenames if not self._is_ignored(Path(dirpath) / f)]

            indent = "  " * depth
            for d in sorted(dirnames):
                lines.append(f"{indent}├── {d}/")
            for f in sorted(filenames)[:20]:  # limit display
                lines.append(f"{indent}├── {f}")
            if len(filenames) > 20:
                lines.append(f"{indent}└── ... ({len(filenames)-20} more)")
        return "\n".join(lines)

    def read_file(self, path: Path | str, max_lines: Optional[int] = None) -> str:
        """Read file content safely. Returns content or error string."""
        full_path = self._resolve(path)
        if not full_path.exists() or not full_path.is_file():
            return f"[ERROR] File not found: {path}"

        if self._is_ignored(full_path):
            return f"[ERROR] File is ignored (gitignore or default): {path}"

        try:
            content = full_path.read_text(encoding="utf-8", errors="replace")
        except Exception as e:
            return f"[ERROR] Could not read file: {e}"

        lines = content.splitlines(keepends=True)
        max_l = max_lines or 999999
        if len(lines) > max_l:
            content = "".join(lines[:max_l]) + f"\n... [truncated, {len(lines) - max_l} more lines]"
        return content

    def write_file(self, path: Path | str, content: str, create_dirs: bool = True) -> str:
        """Write (overwrite) a file. Returns status message."""
        full_path = self._resolve(path)
        if self._is_ignored(full_path):
            return f"[ERROR] Refusing to write to ignored path: {path}"

        try:
            if create_dirs:
                full_path.parent.mkdir(parents=True, exist_ok=True)
            full_path.write_text(content, encoding="utf-8")
            rel = full_path.relative_to(self.root)
            return f"[OK] Wrote {rel} ({len(content)} chars)"
        except Exception as e:
            return f"[ERROR] Failed to write: {e}"

    def edit_file(self, path: Path | str, old_string: str, new_string: str) -> str:
        """Precise search-and-replace edit. Returns result message with diff hint."""
        full_path = self._resolve(path)
        if not full_path.exists():
            return f"[ERROR] File not found for edit: {path}"
        if self._is_ignored(full_path):
            return f"[ERROR] Cannot edit ignored file: {path}"

        try:
            original = full_path.read_text(encoding="utf-8")
        except Exception as e:
            return f"[ERROR] Read failed: {e}"

        if old_string not in original:
            return f"[ERROR] old_string not found in file. Provide exact unique match."

        # Simple replace (user/agent must ensure uniqueness)
        new_content = original.replace(old_string, new_string, 1)
        if new_content == original:
            return "[ERROR] No change performed."

        try:
            full_path.write_text(new_content, encoding="utf-8")
            rel = full_path.relative_to(self.root)

            # Generate a compact unified diff so user (and agent) can see what changed.
            diff = unified_diff(original, new_content, fromfile=f"a/{rel}", tofile=f"b/{rel}", n=3)
            # Keep the result reasonably sized for tool observations.
            diff_lines = diff.splitlines(keepends=True)
            if len(diff_lines) > 40:
                diff = "".join(diff_lines[:40]) + "... (diff truncated)\n"

            result = f"[OK] Edited {rel} (1 replacement)"
            if diff.strip():
                result += f"\n\n```diff\n{diff}```\n"
            return result
        except Exception as e:
            return f"[ERROR] Write after edit failed: {e}"

    def search(self, query: str, file_glob: str = "*", max_results: int = 50) -> List[str]:
        """Very basic grep-like search (case-insensitive)."""
        results: List[str] = []
        for f in self.list_files():
            if not fnmatch.fnmatch(f.name, file_glob) and file_glob != "*":
                continue
            try:
                content = (self.root / f).read_text(errors="ignore")
                for i, line in enumerate(content.splitlines(), 1):
                    if query.lower() in line.lower():
                        results.append(f"{f}:{i}: {line.strip()[:120]}")
                        if len(results) >= max_results:
                            return results
            except Exception:
                continue
        return results

    def _resolve(self, path: Path | str) -> Path:
        p = Path(path)
        if not p.is_absolute():
            p = self.root / p
        return p.resolve()

    def relative(self, path: Path) -> Path:
        try:
            return path.relative_to(self.root)
        except ValueError:
            return path
