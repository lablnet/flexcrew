"""Configuration management using Pydantic for type safety and validation."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from pydantic import BaseModel, Field, field_validator


class AgentConfig(BaseModel):
    """Main configuration for AgentBuild session."""

    # Model specification using LangChain's unified format, e.g.:
    # "openai:gpt-4o", "anthropic:claude-3-5-sonnet-20241022", "groq:llama-3.1-70b", "ollama:llama3"
    model: str = Field(
        default="anthropic:claude-3-5-sonnet-20241022",
        description="Model identifier in 'provider:model' or just 'model' format. Uses langchain init_chat_model.",
    )

    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    max_tokens: Optional[int] = Field(default=None, description="Max output tokens if supported by provider")

    # Project / workspace
    project_root: Path = Field(default_factory=lambda: Path.cwd())
    context_window: int = Field(default=128_000, description="Approximate context window size in tokens for the model")

    # Behavior
    auto_approve_edits: bool = Field(default=False, description="If True, skip confirmation for file writes/edits")
    auto_approve_shell: bool = Field(default=False, description="If True, skip confirmation for shell commands")

    # File handling
    respect_gitignore: bool = True
    max_file_read_lines: int = 2000  # safety cap when reading full files into context

    # UI / output
    stream: bool = True
    show_token_usage: bool = True

    # Memory / persistence
    session_name: Optional[str] = None
    persist_history: bool = False  # future: save/load sessions

    @field_validator("project_root", mode="before")
    @classmethod
    def _validate_project_root(cls, v):
        if isinstance(v, str):
            return Path(v).expanduser().resolve()
        if isinstance(v, Path):
            return v.expanduser().resolve()
        return Path.cwd()

    @classmethod
    def load_from_env(cls, project_root: Optional[Path] = None) -> AgentConfig:
        """Load config preferring env vars then sensible defaults."""
        load_dotenv()

        model = os.getenv("AGENTBUILD_MODEL") or os.getenv("MODEL") or "anthropic:claude-3-5-sonnet-20241022"

        temp_str = os.getenv("AGENTBUILD_TEMPERATURE") or os.getenv("TEMPERATURE")
        temperature = float(temp_str) if temp_str else 0.2

        ctx_str = os.getenv("AGENTBUILD_CONTEXT_WINDOW")
        context_window = int(ctx_str) if ctx_str else 128_000

        return cls(
            model=model,
            temperature=temperature,
            context_window=context_window,
            project_root=project_root or Path.cwd(),
            auto_approve_edits=os.getenv("AGENTBUILD_AUTO_APPROVE_EDITS", "false").lower() == "true",
            auto_approve_shell=os.getenv("AGENTBUILD_AUTO_APPROVE_SHELL", "false").lower() == "true",
            stream=os.getenv("AGENTBUILD_STREAM", "true").lower() != "false",
        )


# Convenience alias
Config = AgentConfig
