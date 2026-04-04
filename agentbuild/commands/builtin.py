"""Built-in commands for core functionality: context, files, edit, summary, model, help, etc."""

from __future__ import annotations

from typing import List

from rich.console import Console
from rich.markdown import Markdown
from rich.panel import Panel
from rich.syntax import Syntax

from agentbuild.commands.base import Command, CommandContext

console = Console()


class HelpCommand(Command):
    name = "help"
    aliases = ["h", "?"]
    help = "Show available commands and shortcuts."

    def execute(self, ctx: CommandContext) -> str:
        lines: List[str] = ["[bold]Available Commands[/bold]"]
        for cmd in ctx.ui.command_registry.list_commands() if hasattr(ctx.ui, "command_registry") else []:
            usage = f" {cmd.usage}" if cmd.usage else ""
            lines.append(f"  [cyan]/{cmd.name}[/cyan]{usage}  — {cmd.help}")
        lines.append("\n[bold]Input Shortcuts[/bold]")
        lines.append("  Enter           Send message")
        lines.append("  Option+Enter    Insert newline (multi-line message)")
        lines.append("  Alt+Enter       Insert newline (or Esc+Enter)")
        lines.append("  Ctrl+C          Cancel / interrupt")
        lines.append("  Ctrl+L          Load/attach a file into context")
        lines.append("  Ctrl+K          Show this help")
        lines.append("  Up/Down         Command history")
        lines.append("\n[bold]Tips[/bold]")
        lines.append("  Mention files with @path/to/file.py in your message")
        lines.append("  Use /context to see token usage")
        lines.append("  Agent has tools for reading, editing and searching files")
        return "\n".join(lines)


class ContextCommand(Command):
    name = "context"
    aliases = ["ctx", "tokens", "usage"]
    help = "Show current context window usage, attached files and message count."

    def execute(self, ctx: CommandContext) -> str:
        summary = ctx.agent.get_context_summary()
        used, total, pct = ctx.agent.usage
        panel = Panel(
            f"{summary}\n\n[bold]Raw[/bold]: {used:,} / {total:,} ({pct:.1f}%)",
            title="Context Window",
            border_style="blue",
        )
        console.print(panel)
        return ""


class FilesCommand(Command):
    name = "files"
    aliases = ["ls", "list", "tree"]
    help = "List project files or show tree."
    usage = "[tree|list] [depth]"

    def execute(self, ctx: CommandContext) -> str:
        ws = ctx.agent.workspace
        if ctx.args and ctx.args[0] == "tree":
            depth = int(ctx.args[1]) if len(ctx.args) > 1 else 2
            console.print(Syntax(ws.tree(max_depth=depth), "text", theme="ansi_dark"))
            return ""
        files = ws.list_files()
        console.print(f"[dim]{len(files)} files[/dim]")
        for f in files[:50]:
            console.print(str(f))
        if len(files) > 50:
            console.print(f"... and {len(files)-50} more")
        return ""


class LoadCommand(Command):
    name = "load"
    aliases = ["attach", "read"]
    help = "Load a file into persistent context (like sidebar)."
    usage = "<file-path>"

    def execute(self, ctx: CommandContext) -> str:
        if not ctx.args:
            return "[yellow]Usage: /load path/to/file.py[/yellow]"
        path = ctx.args[0]
        content = ctx.agent.workspace.read_file(path)
        if content.startswith("[ERROR]"):
            return content
        tokens = ctx.agent.attach_file_content(path, content)
        return f"[green]Attached[/green] {path} (~{tokens} tokens to context)"


class DetachCommand(Command):
    name = "detach"
    help = "Remove a file from persistent context."
    usage = "<file-path>"

    def execute(self, ctx: CommandContext) -> str:
        if not ctx.args:
            return "[yellow]Usage: /detach path/to/file[/yellow]"
        if ctx.agent.context.detach_file(ctx.args[0]):
            return f"[green]Detached[/green] {ctx.args[0]}"
        return "File was not attached."


class SummaryCommand(Command):
    name = "summary"
    aliases = ["summarize"]
    help = "Ask the agent to produce a summary of the project or current context."

    def execute(self, ctx: CommandContext) -> str:
        prompt = "Please provide a concise technical summary of the current project and attached context."
        console.print("[dim]Asking for summary...[/dim]")
        result = ctx.agent.invoke(prompt)
        # The last message is usually the AI response
        msgs = result.get("messages", [])
        if msgs:
            last = msgs[-1]
            content = getattr(last, "content", str(last))
            console.print(Panel(Markdown(content), title="Project Summary", border_style="green"))
        return ""


class ClearCommand(Command):
    name = "clear"
    aliases = ["reset", "new"]
    help = "Clear conversation history and attached context (start fresh)."

    def execute(self, ctx: CommandContext) -> str:
        ctx.agent.reset()
        ctx.agent.context.clear_attached()
        console.print("[green]Conversation and context cleared.[/green]")
        return ""


class ModelCommand(Command):
    name = "model"
    help = "Show current model or switch (note: switching may require restart for full effect)."
    usage = "[new-model-string]"

    def execute(self, ctx: CommandContext) -> str:
        if ctx.args:
            new_model = " ".join(ctx.args)
            console.print(f"[yellow]Model switch requested to {new_model}.[/yellow] Restart the CLI with --model for now.")
            return ""
        return f"Current model: [bold]{ctx.agent.model_name}[/bold]"


# Register all builtin
BUILTIN_COMMANDS = [
    HelpCommand(),
    ContextCommand(),
    FilesCommand(),
    LoadCommand(),
    DetachCommand(),
    SummaryCommand(),
    ClearCommand(),
    ModelCommand(),
]
