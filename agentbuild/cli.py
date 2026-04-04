"""Command line interface entry point for AgentBuild.

Usage:
    agentbuild                  # start interactive TUI-like console
    agentbuild --model openai:gpt-4o
    AGENTBUILD_MODEL=anthropic:claude-3-5-sonnet-20241022 agentbuild
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from agentbuild.core.config import AgentConfig
from agentbuild.ui.console import run_console


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="agentbuild",
        description="AgentBuild — A model-agnostic LangChain/LangGraph coding agent CLI (Claude Desktop / Grok Build style in your terminal)",
    )
    parser.add_argument(
        "--model",
        "-m",
        default=None,
        help="Model string, e.g. openai:gpt-4o, anthropic:claude-3-5-sonnet-20241022, groq:llama-3.1-70b, ollama:llama3",
    )
    parser.add_argument(
        "--project",
        "-p",
        default=None,
        help="Project root directory (defaults to current dir)",
    )
    parser.add_argument(
        "--no-stream",
        action="store_true",
        help="Disable streaming (if supported by provider)",
    )
    parser.add_argument(
        "--auto-approve-edits",
        action="store_true",
        help="Auto-approve file edits (use with caution)",
    )
    parser.add_argument(
        "--version",
        action="store_true",
        help="Print version and exit",
    )

    args = parser.parse_args(argv or sys.argv[1:])

    if args.version:
        from agentbuild import __version__

        print(f"agentbuild {__version__}")
        return 0

    project_root = Path(args.project).resolve() if args.project else None

    config = AgentConfig.load_from_env(project_root=project_root)

    if args.model:
        config.model = args.model
    if args.no_stream:
        config.stream = False
    if args.auto_approve_edits:
        config.auto_approve_edits = True

    # Launch the main experience
    try:
        run_console(config)
    except Exception as e:
        print(f"Fatal error: {e}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
