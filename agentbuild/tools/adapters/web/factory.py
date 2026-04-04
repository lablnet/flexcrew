"""Web search adapter factory.

Chooses the best available web search backend.
Currently only DuckDuckGo (cheap, no key). Easy to extend.
"""

from __future__ import annotations

from typing import Optional

from agentbuild.tools.adapters.web.base import WebSearchAdapter
from agentbuild.tools.adapters.web.duckduckgo import DuckDuckGoAdapter


def get_web_search_adapter(preferred: Optional[str] = None) -> WebSearchAdapter:
    """
    Return a working web search adapter.

    Args:
        preferred: "duckduckgo", "google", "tavily", etc. (future)
    """
    if preferred == "duckduckgo" or preferred is None:
        ddg = DuckDuckGoAdapter()
        if ddg.is_available():
            return ddg

    # Future: add more providers here with their own is_available() check
    # Example:
    # if preferred == "tavily" or preferred is None:
    #     from .tavily import TavilyAdapter
    #     tav = TavilyAdapter()
    #     if tav.is_available():
    #         return tav

    # Fallback to DDG if available
    ddg = DuckDuckGoAdapter()
    if ddg.is_available():
        return ddg

    raise RuntimeError(
        "No web search adapter is available. "
        "Install duckduckgo-search or configure another provider."
    )


def get_default_web_search_adapter() -> WebSearchAdapter:
    """The default cheap web search to use in tools."""
    return get_web_search_adapter()
