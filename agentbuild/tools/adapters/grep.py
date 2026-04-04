"""Grep-based search adapters: pure Python fallback + ripgrep when available."""

from __future__ import annotations

import fnmatch
import os
import shutil
import subprocess
from pathlib import Path
from typing import List

from agentbuild.tools.adapters.base import SearchAdapter, SearchResult


class BasicGrepAdapter(SearchAdapter):
    """Pure Python recursive search. Works everywhere. Not the fastest."""

    name = "basic_grep"

    def is_available(self) -> bool:
        return True

    def search(
        self,
        query: str,
        root: Path,
        glob: str = "*",
        max_results: int = 100,
        case_sensitive: bool = False,
    ) -> List[SearchResult]:
        flags = 0 if case_sensitive else 0  # Python handles separately
        results: List[SearchResult] = []
        q = query if case_sensitive else query.lower()

        for dirpath, dirnames, filenames in os.walk(root):
            # prune dot dirs
            dirnames[:] = [d for d in dirnames if not d.startswith(".")]

            for fname in filenames:
                if not fnmatch.fnmatch(fname, glob) and glob != "*":
                    continue
                fpath = Path(dirpath) / fname
                try:
                    with open(fpath, encoding="utf-8", errors="ignore") as f:
                        for i, line in enumerate(f, 1):
                            hay = line if case_sensitive else line.lower()
                            if q in hay:
                                results.append(
                                    SearchResult(
                                        path=fpath.relative_to(root),
                                        line=i,
                                        content=line.rstrip()[:200],
                                        match_type="text",
                                    )
                                )
                                if len(results) >= max_results:
                                    return results
                except Exception:
                    continue
        return results


class RipgrepAdapter(SearchAdapter):
    """Fast ripgrep adapter. Preferred when `rg` binary is present."""

    name = "ripgrep"

    def is_available(self) -> bool:
        return shutil.which("rg") is not None

    def search(
        self,
        query: str,
        root: Path,
        glob: str = "*",
        max_results: int = 100,
        case_sensitive: bool = False,
    ) -> List[SearchResult]:
        cmd = ["rg", "--line-number", "--no-heading", "--color", "never", "--max-columns", "200"]
        if not case_sensitive:
            cmd.append("-i")
        if glob != "*":
            cmd.extend(["--glob", glob])
        cmd.extend([query, str(root)])

        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=15)
            lines = proc.stdout.strip().split("\n") if proc.stdout else []
        except Exception:
            return []

        results: List[SearchResult] = []
        for line in lines:
            if not line.strip():
                continue
            # rg format: path:line:content
            try:
                path_part, line_no, content = line.split(":", 2)
                p = Path(path_part)
                results.append(
                    SearchResult(
                        path=p.relative_to(root) if p.is_absolute() else p,
                        line=int(line_no),
                        content=content.strip()[:200],
                        match_type="text",
                    )
                )
                if len(results) >= max_results:
                    break
            except Exception:
                continue
        return results


def get_best_search_adapter() -> SearchAdapter:
    """Return the best available search adapter (ripgrep > basic)."""
    rg = RipgrepAdapter()
    if rg.is_available():
        return rg
    return BasicGrepAdapter()
