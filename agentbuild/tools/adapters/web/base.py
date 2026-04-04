"""Base interface for Web Search Adapters.

User request:
> "support cheap web search for now but we may need adapter so if we want to extend to add google or bing"

This folder (`adapters/web/`) is completely separate from local code search adapters.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import List, Optional


@dataclass
class WebSearchResult:
    """Normalized result from any web search provider."""
    title: str
    url: str
    snippet: str
    source: str = "unknown"   # e.g. "duckduckgo", "google", "bing"


class WebSearchAdapter(ABC):
    """Abstract base for all web search backends."""

    name: str = "base"

    @abstractmethod
    def search(
        self,
        query: str,
        max_results: int = 10,
        region: str = "wt-wt",   # wt-wt = worldwide, us-en, uk-en, etc.
    ) -> List[WebSearchResult]:
        """Perform a web search and return normalized results."""
        ...

    @abstractmethod
    def is_available(self) -> bool:
        """Return True if this adapter can be used (keys present, package installed, etc)."""
        ...

    def search_with_fallback(
        self, query: str, max_results: int = 10
    ) -> List[WebSearchResult]:
        """Convenience that falls back to empty list on error."""
        try:
            return self.search(query, max_results=max_results)
        except Exception:
            return []
