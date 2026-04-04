"""Web search tools for the agent (external knowledge).

This is the "web search" the user asked about.
- Default: cheap DuckDuckGo (no key)
- Architecture: Adapter pattern in tools/adapters/web/
- Easy to extend with Google, Bing, Tavily, Serper, etc.
"""

from __future__ import annotations

from typing import Optional

from langchain_core.tools import tool

from agentbuild.tools.adapters.web.factory import get_default_web_search_adapter


# We don't need workspace for web search, so no set_workspace here.

_web_adapter = None


def _get_adapter():
    global _web_adapter
    if _web_adapter is None:
        _web_adapter = get_default_web_search_adapter()
    return _web_adapter


@tool("web_search", return_direct=False)
def web_search(query: str, max_results: int = 8) -> str:
    """Search the web for current information, facts, documentation, news, or anything not in the local codebase.

    Use this when:
    - The user asks about recent events, prices, APIs, libraries, or external knowledge
    - You need up-to-date information that might not be in the project's files
    - You want to research how to solve a problem using public knowledge

    This uses a cheap/free backend by default (DuckDuckGo). You can later swap the adapter
    for Google, Bing, Tavily, etc. without changing how the agent calls this tool.
    """
    adapter = _get_adapter()
    results = adapter.search(query, max_results=max_results)

    if not results:
        return f"No web results found for: {query}"

    lines = []
    for i, r in enumerate(results, 1):
        lines.append(f"{i}. {r.title}\n   {r.url}\n   {r.snippet[:300]}")
    return "\n\n".join(lines)


@tool("web_search_simple", return_direct=False)
def web_search_simple(query: str) -> str:
    """Simpler web search that returns a compact summary (good for quick facts)."""
    adapter = _get_adapter()
    results = adapter.search(query, max_results=5)
    if not results:
        return f"No results for {query}"
    return "\n".join(f"- {r.title}: {r.url}" for r in results)


WEB_TOOLS = [web_search, web_search_simple]
