"""Rich + prompt_toolkit Console UI.

Provides:
- Beautiful chat rendering
- Advanced input "box" with history, multiline, keybindings
- Slash command support (extensible via CommandRegistry)
- Context window display
- @file mention auto-attach
- Approval prompts for edits and shell
- Shortcuts (Ctrl+L load, Ctrl+K help, etc)

This is the "desktop in the terminal" experience.
"""

from __future__ import annotations

import re
import shutil
import threading
from io import StringIO
from pathlib import Path
from typing import List, Optional

from prompt_toolkit import print_formatted_text
from prompt_toolkit.formatted_text import ANSI, HTML
from prompt_toolkit import PromptSession
from prompt_toolkit.history import FileHistory, InMemoryHistory
from prompt_toolkit.key_binding import KeyBindings
from prompt_toolkit.styles import Style
from rich.console import Console
from rich.markdown import Markdown
from rich.markup import escape
from rich.panel import Panel
from rich.rule import Rule
from rich.syntax import Syntax
from rich.table import Table
from rich.text import Text

from agentbuild.commands import BUILTIN_COMMANDS, CommandContext, CommandRegistry
from agentbuild.core.agent import CodingAgent
from agentbuild.core.config import AgentConfig
from agentbuild.core.workspace import Workspace

console = Console()


class ConsoleUI:
    """Main interactive console application."""

    def __init__(self, config: Optional[AgentConfig] = None):
        self.config = config or AgentConfig.load_from_env()
        self.workspace = Workspace(
            self.config.project_root,
            respect_gitignore=self.config.respect_gitignore,
        )
        self.agent = CodingAgent(self.config, self.workspace)

        self.command_registry = CommandRegistry()
        for cmd in BUILTIN_COMMANDS:
            self.command_registry.register(cmd)

        self.session: Optional[PromptSession] = None
        self._setup_prompt_session()

        self.running = True
        self._print_welcome()

    def _setup_prompt_session(self) -> None:
        history_file = self.config.project_root / ".agentbuild" / "history.txt"
        history_file.parent.mkdir(parents=True, exist_ok=True)

        kb = KeyBindings()

        @kb.add("c-l")  # Ctrl+L
        def _(event):
            """Load/attach a file quickly."""
            event.app.exit(result="/load ")

        @kb.add("c-k")  # Ctrl+K
        def _(event):
            event.app.exit(result="/help")

        @kb.add("c-c")  # Ctrl+C - let it bubble for interrupt handling in loop
        def _(event):
            event.app.exit(result="")

        @kb.add("enter")
        def _(event):
            """Plain Enter sends the message."""
            event.current_buffer.validate_and_handle()

        @kb.add("escape", "enter")  # Alt/Option + Enter (or Esc+Enter) for newline
        def _(event):
            event.current_buffer.insert_text("\n")

        style = Style.from_dict(
            {
                "prompt": "bold cyan",
                "bottom-toolbar": "dim",
            }
        )

        try:
            self.session = PromptSession(
                history=FileHistory(str(history_file)),
                multiline=True,
                key_bindings=kb,
                style=style,
                message=self._get_input_prompt,
                bottom_toolbar=self._bottom_toolbar,
            )
        except Exception:
            # Fallback to memory history if file issues
            self.session = PromptSession(
                history=InMemoryHistory(),
                multiline=True,
                key_bindings=kb,
                style=style,
                message=self._get_input_prompt,
                bottom_toolbar=self._bottom_toolbar,
            )

    def _get_input_prompt(self):
        # Use prompt_toolkit HTML for coloring (not Rich markup)
        return HTML('<ansicyan>›</ansicyan> ')

    def _rich_to_ansi(self, renderable) -> str:
        """Render any Rich object to an ANSI string safe for print_formatted_text."""
        buf = StringIO()
        cols = shutil.get_terminal_size((100, 24)).columns
        c = Console(file=buf, force_terminal=True, width=cols, legacy_windows=False, highlight=False)
        c.print(renderable)
        return buf.getvalue()

    def _bottom_toolbar(self):
        # Return FormattedText (list of tuples) instead of HTML.
        # "dim bold" on keys keeps them scannable but subtle.
        items = [
            ("dim bold", "Enter"), ("dim", " send  "),
            ("dim bold", "Opt+Enter"), ("dim", " new line  "),
            ("dim bold", "Ctrl+L"), ("dim", " load  "),
            ("dim bold", "Ctrl+K"), ("dim", " help"),
        ]
        if getattr(self, "_processing", False):
            items.extend([("dim", "   "), ("reverse", " processing… ")])
        return items

    def _print_header(self, compact: bool = False) -> None:
        """Nice top status: workspace dir on left, model + context on the right."""
        used, total, pct = self.agent.usage
        ws = str(self.workspace.root)
        model = self.agent.model_name

        # Short model name
        if len(model) > 18:
            model = model[:15] + "…"

        # Token usage color
        if pct >= 85:
            tcol = "bold red"
        elif pct >= 55:
            tcol = "bold yellow"
        else:
            tcol = "green"

        if compact:
            # Compact: always clean single line using short dir name
            short_ws = self.workspace.root.name
            console.print(
                f"[dim]{short_ws}[/]  [magenta]{model}[/] [dim]·[/] [{tcol}]{used:,}/{total:,} ({pct:.1f}%)[/]"
            )
        else:
            # Full startup header with reliable alignment
            if len(ws) > 52:
                ws = "…" + ws[-49:]
            left = f"[bold blue]📁 {ws}[/]"
            right = f"[magenta]{model}[/]  [dim]│[/]  [{tcol}]{used:,} / {total:,} ({pct:.1f}%)[/]"
            table = Table.grid(expand=True)
            table.add_column(justify="left", overflow="ellipsis")
            table.add_column(justify="right", no_wrap=True)
            table.add_row(left, right)
            console.print(table)
            console.print(Rule(style="dim blue", characters="─"))

    def _print_welcome(self) -> None:
        # Beautiful top header with workspace + model/context
        self._print_header(compact=False)

        # Subtle welcome / usage info
        welcome_text = (
            "[bold cyan]AgentBuild[/]  [dim]•[/]  LangChain + LangGraph coding agent\n\n"
            "[bold]Enter[/] to send   •   [bold]Option+Enter[/] (or Alt+Enter) for new line\n"
            "[dim]@file.py[/dim] to attach files   •   [dim]/help[/dim] for commands"
        )
        console.print(Panel(welcome_text, border_style="dim blue", padding=(0, 1)))
        console.print()  # small spacing

    def _parse_mentions(self, text: str) -> List[str]:
        """Extract @file paths from the user message."""
        # Match @something.ext or @path/with/slashes/file.py
        pattern = r"@([A-Za-z0-9_./\\-]+?\.[A-Za-z0-9]+)"
        matches = re.findall(pattern, text)
        # Also allow without extension for directories sometimes
        return matches

    def _attach_mentions(self, text: str) -> str:
        """Auto-attach mentioned files into agent context and strip or keep the @mention."""
        mentions = self._parse_mentions(text)
        for m in mentions:
            try:
                content = self.workspace.read_file(m)
                if not content.startswith("[ERROR]"):
                    self.agent.attach_file_content(m, content[:20000])  # cap size
                    console.print(f"[yellow]⊕[/] Attached via mention: [bold]{m}[/]")
            except Exception:
                pass
        return text

    def _render_assistant_message(self, content: str) -> None:
        try:
            md = Markdown(content)
            console.print(Panel(md, title="[bold green]Assistant[/]", border_style="green", padding=(0, 1)))
        except Exception:
            console.print(Panel(content, title="[bold green]Assistant[/]", border_style="green"))

    def _render_tool_result(self, name: str, content: str) -> None:
        """Render a tool result nicely. Special case diffs and edit results."""
        c = (content or "").strip()

        # Detect diff blocks or edit results that contain diffs
        if "```diff" in c or c.startswith("--- ") or "\n@@ " in c or "\n--- a/" in c:
            # Try to extract the diff content
            diff_text = c
            if "```diff" in c:
                try:
                    start = c.find("```diff") + 7
                    end = c.find("```", start)
                    if end > start:
                        diff_text = c[start:end].strip()
                except Exception:
                    pass

            try:
                syntax = Syntax(diff_text, "diff", theme="monokai", line_numbers=False, word_wrap=True)
                console.print(Panel(syntax, title=f"[yellow]↳ {name}[/]", border_style="yellow", padding=(0, 1)))
                return
            except Exception:
                pass  # fall through to plain

        # Default compact view for other tools
        short = c[:300].replace("\n", " ")
        if len(c) > 300:
            short += " …"
        console.print(f"[yellow]↳[/] [bold yellow]{name}[/]: [dim]{escape(short)}[/]")

    def _approve_action(self, description: str, auto: bool) -> bool:
        if auto:
            console.print(f"[yellow]Auto-approved:[/yellow] {description}")
            return True
        console.print(Panel(f"[bold yellow]⚠ Approval required[/]\n{description}", border_style="yellow"))
        ans = input("Approve? [y/N]: ").strip().lower()
        return ans in ("y", "yes")

    def _maybe_handle_approval(self, last_result: dict) -> None:
        """Inspect the last agent turn for dangerous operations and confirm.

        For a real clone we would intercept tool execution. For MVP we do a post-hoc nice message
        and rely on the user seeing the tool output.
        """
        # Future improvement: wrap tools with approval layer.
        pass

    def run(self) -> None:
        """Main REPL loop with nice colored header at top showing workspace + model + tokens."""
        while self.running:
            # ── Top status bar (left = workspace, right = model + context)
            if getattr(self, "_skip_header_once", False):
                self._skip_header_once = False
            else:
                self._print_header(compact=True)

            try:
                user_input = self.session.prompt() if self.session else input("› ")
            except (KeyboardInterrupt, EOFError):
                console.print("\n[dim]Goodbye.[/dim]")
                break

            user_input = user_input.strip()
            if not user_input:
                continue

            # Slash commands
            cmd_ctx = CommandContext(agent=self.agent, ui=self, args=[], raw_input=user_input)
            if self.command_registry.handle(user_input, cmd_ctx):
                continue

            # Handle exit
            if user_input.lower() in ("/exit", "/quit", "exit", "quit"):
                break

            # @mentions -> attach files
            processed_input = self._attach_mentions(user_input)

            # The prompt's own submitted line is left in the scrollback as the record
            # of what was sent. We add a lightweight "Thinking…" marker from the main
            # thread so it is obvious the message was accepted and work has started.
            try:
                print_formatted_text(HTML('<style fg="gray">Thinking…</style>'))
            except Exception:
                try:
                    print_formatted_text("Thinking…")
                except Exception:
                    pass

            self._processing = True
            try:
                from prompt_toolkit.application import get_app
                get_app().invalidate()
            except Exception:
                pass

            def _bg_work(text: str):
                try:
                    result = self.agent.invoke(text)
                    assistant = self.agent.get_last_ai_content()
                    tool_lines = self.agent.get_recent_tool_activity()

                    # Render outputs via capture -> print_formatted_text so they appear
                    # above the live prompt (input stays pinned at bottom).
                    blocks = []
                    if assistant:
                        try:
                            md = Markdown(assistant)
                            blocks.append(Panel(md, title="[bold green]Assistant[/]", border_style="green", padding=(0, 1)))
                        except Exception:
                            blocks.append(assistant)

                    if tool_lines:
                        for line in tool_lines:
                            if ":" in line:
                                nm, rst = line.split(":", 1)
                                # For diff-aware we call the renderer but capture its effect.
                                # Simpler: build equivalent rich objects here.
                                c = rst.strip()
                                if "```diff" in c or c.startswith("--- ") or "\n@@ " in c:
                                    diff_text = c
                                    if "```diff" in c:
                                        try:
                                            st = c.find("```diff") + 7
                                            en = c.find("```", st)
                                            if en > st:
                                                diff_text = c[st:en].strip()
                                        except Exception:
                                            pass
                                    try:
                                        blocks.append(Panel(Syntax(diff_text, "diff", theme="monokai", line_numbers=False), title=f"[yellow]↳ {nm.strip()}[/]", border_style="yellow", padding=(0, 1)))
                                    except Exception:
                                        blocks.append(f"↳ {nm.strip()}: {c[:200]}")
                                else:
                                    short = c[:280].replace("\n", " ")
                                    if len(c) > 280: short += " …"
                                    # Use a Rich Text so it goes through the ansi capturer
                                    blocks.append(Text.from_markup(f"[yellow]↳[/] [bold yellow]{nm.strip()}[/]: [dim]{short}[/]"))

                    # Schedule emission on the main event loop thread if possible.
                    # Calling print_formatted_text directly from a worker thread is unreliable.
                    def _emit_blocks_safely(blks):
                        for b in blks:
                            try:
                                if isinstance(b, str):
                                    b = Text.from_markup(b)
                                ansi = self._rich_to_ansi(b)
                                print_formatted_text(ANSI(ansi.rstrip("\n")))
                            except Exception:
                                console.print(b)
                        try:
                            print_formatted_text("·····························································································································")
                        except Exception:
                            console.print(Rule(style="dim", characters="·"))

                    scheduled = False
                    try:
                        app = get_app()
                        if app and getattr(app, "loop", None):
                            app.loop.call_soon_threadsafe(lambda bs=blocks: _emit_blocks_safely(bs))
                            scheduled = True
                    except Exception:
                        pass

                    if not scheduled:
                        # Fallback (may fight the prompt a bit, but better than silent failure)
                        _emit_blocks_safely(blocks)
                except KeyboardInterrupt:
                    def _emit_int():
                        try:
                            print_formatted_text("[yellow]Interrupted by user.[/yellow]")
                        except Exception:
                            console.print("[yellow]Interrupted by user.[/yellow]")
                    try:
                        app = get_app()
                        app.loop.call_soon_threadsafe(_emit_int)
                    except Exception:
                        _emit_int()
                except Exception as ex:
                    def _emit_err(msg):
                        try:
                            print_formatted_text(msg)
                        except Exception:
                            console.print(msg)
                    try:
                        app = get_app()
                        app.loop.call_soon_threadsafe(lambda m=f"[red]Agent error:[/red] {escape(str(ex))}": _emit_err(m))
                    except Exception:
                        _emit_err(f"[red]Agent error:[/red] {escape(str(ex))}")
                finally:
                    self._processing = False
                    try:
                        from prompt_toolkit.application import get_app
                        get_app().invalidate()
                    except Exception:
                        pass

            threading.Thread(target=_bg_work, args=(processed_input,), daemon=True).start()

            # Skip re-printing the header immediately so the just-sent message + Thinking… stay
            # as the most recent thing before the new input prompt.
            self._skip_header_once = True

            # Immediately loop back → new prompt (input field stays at bottom).

        console.print("[dim]Session ended.[/dim]")


def run_console(config: Optional[AgentConfig] = None) -> None:
    """Public entry to launch the console UI."""
    ui = ConsoleUI(config)
    ui.run()
