"""Filename and symbol search adapters."""

from __future__ import annotations

import fnmatch
import os
import re
from pathlib import Path
from typing import List

from agentbuild.tools.adapters.base import SearchAdapter, SearchResult


class FilenameSearchAdapter(SearchAdapter):
    """Search by filename / path glob."""

    name = "filename"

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
        q = query if case_sensitive else query.lower()
        results: List[SearchResult] = []

        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if not d.startswith(".")]
            for fname in filenames:
                full = str(Path(dirpath) / fname)
                hay = full if case_sensitive else full.lower()
                if q in hay or fnmatch.fnmatch(fname, f"*{query}*"):
                    results.append(
                        SearchResult(
                            path=Path(full).relative_to(root),
                            line=0,
                            content=fname,
                            match_type="filename",
                        )
                    )
                    if len(results) >= max_results:
                        return results
        return results


class SymbolSearchAdapter(SearchAdapter):
    """Very lightweight 'symbol' search using regex for common definitions.

    Looks for function/class/def signatures. Not a real parser.
    Good enough for agent to get an overview.
    """

    name = "symbol"

    # Rough patterns for several languages
    PATTERNS = [
        re.compile(r"^\s*(def|async def)\s+([a-zA-Z_][\w]*)", re.M),
        re.compile(r"^\s*class\s+([a-zA-Z_][\w]*)", re.M),
        re.compile(r"^\s*(export\s+)?(function|const|let|var)\s+([a-zA-Z_][\w]*)", re.M),
        re.compile(r"^\s*(pub\s+)?(fn|struct|enum|trait|impl)\s+([a-zA-Z_][\w]*)", re.M),  # rust
    ]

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
        q = query if case_sensitive else query.lower()
        results: List[SearchResult] = []

        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if not d.startswith(".")]
            for fname in filenames:
                if glob != "*" and not fnmatch.fnmatch(fname, glob):
                    continue
                fpath = Path(dirpath) / fname
                try:
                    text = fpath.read_text(encoding="utf-8", errors="ignore")
                    for pat in self.PATTERNS:
                        for m in pat.finditer(text):
                            symbol = m.group(2) or m.group(1) or m.group(0)
                            if q in (symbol.lower() if not case_sensitive else symbol):
                                line_no = text[: m.start()].count("\n") + 1
                                results.append(
                                    SearchResult(
                                        path=fpath.relative_to(root),
                                        line=line_no,
                                        content=m.group(0).strip()[:120],
                                        match_type="symbol",
                                    )
                                )
                                if len(results) >= max_results:
                                    return results
                except Exception:
                    continue
        return results
