"""DuckDuckGo web search adapter (cheap / no-key default).

Note: The original `duckduckgo-search` package was renamed to `ddgs`.
We try both for compatibility.

This is the recommended cheap starting point for web search.
Later add adapters for Google, Bing, Tavily, Brave, etc.
"""

from __future__ import annotations

from typing import List

from agentbuild.tools.adapters.web.base import WebSearchAdapter, WebSearchResult

DDGS = None

# Try modern name first
try:
    from ddgs import DDGS as _DDGS
    DDGS = _DDGS
    DDGS_AVAILABLE = True
    _DDGS_SOURCE = "ddgs"
except ImportError:
    try:
        from duckduckgo_search import DDGS as _DDGS
        DDGS = _DDGS
        DDGS_AVAILABLE = True
        _DDGS_SOURCE = "duckduckgo_search (deprecated name)"
    except ImportError:
        DDGS_AVAILABLE = False
        _DDGS_SOURCE = "none"


class DuckDuckGoAdapter(WebSearchAdapter):
    """Free/cheap web search using DuckDuckGo (no API key)."""

    name = "duckduckgo"

    def is_available(self) -> bool:
        return DDGS_AVAILABLE and DDGS is not None

    def search(
        self,
        query: str,
        max_results: int = 10,
        region: str = "wt-wt",
    ) -> List[WebSearchResult]:
        if not self.is_available():
            raise RuntimeError(
                "No DuckDuckGo backend available. Install with: uv pip install ddgs"
            )

        results: List[WebSearchResult] = []

        with DDGS() as ddgs:  # type: ignore
            for r in ddgs.text(query, region=region, max_results=max_results):
                title = r.get("title") or r.get("text", "")
                url = r.get("href") or r.get("url", "")
                body = r.get("body") or r.get("snippet", "") or r.get("text", "")
                results.append(
                    WebSearchResult(
                        title=title,
                        url=url,
                        snippet=body[:400],
                        source=self.name,
                    )
                )
                if len(results) >= max_results:
                    break

        return results
