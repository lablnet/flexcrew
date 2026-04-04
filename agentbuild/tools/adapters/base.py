"""Base classes and protocols for pluggable tool adapters (search, etc)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import List, Protocol


@dataclass
class SearchResult:
    path: Path
    line: int
    content: str
    match_type: str = "text"  # text, symbol, filename, semantic


class SearchAdapter(ABC):
    """Pluggable search backend."""

    name: str = "base"

    @abstractmethod
    def search(
        self,
        query: str,
        root: Path,
        glob: str = "*",
        max_results: int = 100,
        case_sensitive: bool = False,
    ) -> List[SearchResult]:
        ...

    @abstractmethod
    def is_available(self) -> bool:
        """Whether this adapter can run in the current environment."""
        ...


class FileGlobAdapter:
    """Simple adapter for finding files by glob pattern (not content)."""

    name = "glob"

    def find_files(
        self,
        pattern: str,
        root: Path,
        respect_ignores: bool = True,
        max_results: int = 200,
    ) -> List[Path]:
        import fnmatch
        import os

        results: List[Path] = []
        for dirpath, dirnames, filenames in os.walk(root):
            # Simple pruning
            dirnames[:] = [d for d in dirnames if not d.startswith(".")]
            for fname in filenames:
                if fnmatch.fnmatch(fname, pattern) or fnmatch.fnmatch(str(Path(dirpath) / fname), pattern):
                    p = Path(dirpath) / fname
                    try:
                        results.append(p.relative_to(root))
                    except ValueError:
                        results.append(p)
                    if len(results) >= max_results:
                        return results
        return results
