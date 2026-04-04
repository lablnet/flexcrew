"""Base classes for extensible slash commands (Command pattern)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional

from rich.console import Console

console = Console()


@dataclass
class CommandContext:
    """Context passed to every command handler."""
    agent: Any  # CodingAgent (avoid circular import at top level)
    ui: Any     # ConsoleUI or future UI
    args: List[str]
    raw_input: str


class Command(ABC):
    """Abstract base for a slash command."""

    name: str
    aliases: List[str] = []
    help: str = "No help available."
    usage: str = ""

    @abstractmethod
    def execute(self, ctx: CommandContext) -> Optional[str]:
        """Execute and return optional message to display."""
        ...

    def matches(self, cmd: str) -> bool:
        cmd = cmd.lower().lstrip("/")
        return cmd == self.name or cmd in self.aliases


class CommandRegistry:
    """Registry for all available commands. Easy to extend."""

    def __init__(self):
        self._commands: Dict[str, Command] = {}

    def register(self, command: Command) -> None:
        self._commands[command.name] = command
        for alias in command.aliases:
            self._commands[alias] = command

    def get(self, name: str) -> Optional[Command]:
        return self._commands.get(name.lower().lstrip("/"))

    def list_commands(self) -> List[Command]:
        # Dedup by name
        seen = set()
        out = []
        for c in self._commands.values():
            if c.name not in seen:
                seen.add(c.name)
                out.append(c)
        return sorted(out, key=lambda c: c.name)

    def handle(self, raw: str, ctx: CommandContext) -> bool:
        """Return True if it was a command that was handled."""
        if not raw.startswith("/"):
            return False
        parts = raw.strip().split()
        cmd_name = parts[0]
        args = parts[1:]

        cmd = self.get(cmd_name)
        if not cmd:
            console.print(f"[red]Unknown command:[/red] {cmd_name}. Type /help for available commands.")
            return True

        ctx.args = args
        ctx.raw_input = raw
        try:
            msg = cmd.execute(ctx)
            if msg:
                console.print(msg)
        except Exception as e:
            console.print(f"[red]Command error:[/red] {e}")
        return True
