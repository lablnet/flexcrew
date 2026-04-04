"""LLM Factory - Create any chat model supported by LangChain using the unified init_chat_model.

This is the key to 'support every model in the LangChain ecosystem'.
"""

from __future__ import annotations

import os
from typing import Optional

from langchain.chat_models import init_chat_model
from langchain_core.language_models.chat_models import BaseChatModel

from agentbuild.core.config import AgentConfig


def create_chat_model(config: Optional[AgentConfig] = None, model: Optional[str] = None) -> BaseChatModel:
    """Create a chat model from config or string.

    Examples of valid model strings:
        - "openai:gpt-4o"
        - "anthropic:claude-3-5-sonnet-20241022"
        - "groq:llama-3.1-70b-versatile"
        - "google_genai:gemini-1.5-pro"
        - "ollama:llama3"
        - "ollama:gemma4:12b-mlx"     # your local MLX model via Ollama
        - "gpt-4o"  (will try to infer provider)

    The required provider package (langchain-openai, etc) must be installed by the user.
    init_chat_model will raise a helpful error if not.
    """
    cfg = config or AgentConfig()
    model_name = model or cfg.model

    # Pass through common params
    kwargs = {
        "model": model_name,
        "temperature": cfg.temperature,
    }
    if cfg.max_tokens:
        kwargs["max_tokens"] = cfg.max_tokens

    # Allow overriding via explicit provider in env if needed
    provider = os.getenv("AGENTBUILD_MODEL_PROVIDER")
    if provider:
        kwargs["model_provider"] = provider

    try:
        llm = init_chat_model(**kwargs)
        return llm
    except Exception as e:
        # Re-raise with guidance
        hint = (
            f"\n\nTo use model '{model_name}', make sure the corresponding integration is installed.\n"
            "Common installs:\n"
            "  uv pip install langchain-ollama        # for local Ollama models\n"
            "  uv pip install langchain-openai        # OpenAI / Azure / xAI\n"
            "  uv pip install langchain-anthropic     # Claude\n"
            "  uv pip install langchain-groq\n"
            "  uv pip install langchain-google-genai\n\n"
            "Or: uv pip install 'agentbuild[all]'\n\n"
            "For Ollama:\n"
            "  - Make sure 'ollama serve' is running\n"
            "  - Run: ollama pull <your-model>\n"
            "  - Use format: ollama:gemma4:12b-mlx"
        )
        raise RuntimeError(f"Failed to initialize model '{model_name}': {e}{hint}") from e


def get_model_display_name(llm: BaseChatModel) -> str:
    """Try to get a nice name for the header."""
    if hasattr(llm, "model") and llm.model:
        return str(llm.model)
    if hasattr(llm, "model_name") and llm.model_name:
        return str(llm.model_name)
    return llm.__class__.__name__
