"""Advanced search tools with adapter support.

The agent gets multiple specialized search capabilities:
- text_search (best available grep)
- filename_search
- symbol_search
- glob_find
"""

from __future__ import annotations

from pathlib import Path
from typing import Optional

from langchain_core.tools import tool

from agentbuild.core.workspace import Workspace
from agentbuild.tools.adapters.filename import FilenameSearchAdapter, SymbolSearchAdapter
from agentbuild.tools.adapters.grep import get_best_search_adapter


_workspace: Optional[Workspace] = None


def set_workspace(ws: Workspace) -> None:
    global _workspace
    _workspace = ws


def _ws() -> Workspace:
    if _workspace is None:
        raise RuntimeError("Workspace not configured for search tools")
    return _workspace


_text_adapter = get_best_search_adapter()
_filename_adapter = FilenameSearchAdapter()
_symbol_adapter = SymbolSearchAdapter()


@tool("text_search", return_direct=False)
def text_search(query: str, glob: str = "*", max_results: int = 50) -> str:
    """Search file *contents* using the best available engine (ripgrep if installed, else Python).

    This is the primary search tool for finding code, strings, comments, etc.
    """
    ws = _ws()
    results = _text_adapter.search(
        query=query,
        root=ws.root,
        glob=glob,
        max_results=max_results,
    )
    if not results:
        return f"No matches for text search: '{query}'"
    return "\n".join(f"{r.path}:{r.line}: {r.content}" for r in results)


@tool("filename_search", return_direct=False)
def filename_search(query: str, max_results: int = 30) -> str:
    """Search for files by name or path fragment."""
    ws = _ws()
    results = _filename_adapter.search(query, ws.root, max_results=max_results)
    if not results:
        return f"No files matching name search: '{query}'"
    return "\n".join(str(r.path) for r in results)


@tool("symbol_search", return_direct=False)
def symbol_search(query: str, max_results: int = 30) -> str:
    """Find function, class, struct, or other symbol definitions (lightweight regex based)."""
    ws = _ws()
    results = _symbol_adapter.search(query, ws.root, max_results=max_results)
    if not results:
        return f"No symbols found for '{query}'"
    return "\n".join(f"{r.path}:{r.line}: {r.content}" for r in results)


@tool("glob_find", return_direct=False)
def glob_find(pattern: str, max_results: int = 50) -> str:
    """Find files matching a glob pattern (e.g. '**/*.py', '*.tsx', 'src/**/*.ts')."""
    ws = _ws()
    # Reuse filename adapter for simplicity (it already does fnmatch style)
    from agentbuild.tools.adapters.filename import FilenameSearchAdapter

    adapter = FilenameSearchAdapter()
    # We abuse the search slightly
    res = []
    for dirpath, dirnames, filenames in __import__("os").walk(ws.root):
        dirnames[:] = [d for d in dirnames if not d.startswith(".")]
        for f in filenames:
            p = str(Path(dirpath) / f)
            import fnmatch

            if fnmatch.fnmatch(p, pattern) or fnmatch.fnmatch(f, pattern):
                try:
                    res.append(str(Path(p).relative_to(ws.root)))
                except Exception:
                    res.append(p)
                if len(res) >= max_results:
                    break
    if not res:
        return f"No files for glob: {pattern}"
    return "\n".join(res[:max_results])


SEARCH_TOOLS = [text_search, filename_search, symbol_search, glob_find]
