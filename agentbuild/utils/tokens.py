"""Token estimation utilities. Works across model families with fallbacks."""

from __future__ import annotations

import re
from functools import lru_cache
from typing import Optional

try:
    import tiktoken
except ImportError:
    tiktoken = None


def estimate_tokens(text: str | None, model_hint: Optional[str] = None) -> int:
    """Best-effort token estimation.

    - Uses tiktoken for OpenAI models when available.
    - Rough heuristic fallback: ~4 chars per token + word overhead.
    """
    if not text:
        return 0

    text = str(text)

    if tiktoken and model_hint and ("gpt" in model_hint.lower() or "openai" in model_hint.lower()):
        try:
            enc = _get_tiktoken_encoder(model_hint)
            return len(enc.encode(text))
        except Exception:
            pass  # fallthrough

    # Generic good heuristic used by many CLIs
    # ~ 3.8-4.2 chars per token for English/code mix
    chars = len(text)
    words = len(re.findall(r"\b\w+\b", text))
    return max(1, int((chars / 3.8) + (words * 0.2)))


@lru_cache(maxsize=8)
def _get_tiktoken_encoder(model: str):
    if not tiktoken:
        raise RuntimeError("tiktoken not available")
    # Map common names
    name = "cl100k_base"
    lower = model.lower()
    if "gpt-4o" in lower or "gpt-4-turbo" in lower:
        name = "o200k_base"
    elif "gpt-4" in lower:
        name = "cl100k_base"
    elif "gpt-3.5" in lower:
        name = "cl100k_base"
    try:
        return tiktoken.get_encoding(name)
    except Exception:
        return tiktoken.get_encoding("cl100k_base")
