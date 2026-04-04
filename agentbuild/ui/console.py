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

from prompt_toolkit.application import Application
from prompt_toolkit.buffer import Buffer
from prompt_toolkit.data_structures import Point
from prompt_toolkit.filters import Condition
from prompt_toolkit.formatted_text import ANSI, HTML
from prompt_toolkit.history import FileHistory, InMemoryHistory
from prompt_toolkit.key_binding import KeyBindings
from prompt_toolkit.layout import Dimension, HSplit, Layout, VSplit, Window
from prompt_toolkit.layout.controls import BufferControl, FormattedTextControl
from prompt_toolkit.layout.margins import ConditionalMargin, ScrollbarMargin
from prompt_toolkit.styles import Style
from rich.console import Console
from rich.markdown import Markdown
from rich.markup import escape
from rich.panel import Panel
from rich.rule import Rule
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

        self.running = True
        self._processing = False
        self.conversation_blocks: list[str] = []
        self.app: Optional[Application] = None

        self._setup_input_buffer()
        self.app = self._build_application()

        self.pending_approval = None

        # Register approval handler for shell commands (and potentially others)
        try:
            from agentbuild.tools.shell_tools import set_approval_handler
            set_approval_handler(self._shell_approval_handler)
        except Exception:
            pass

    def _rich_to_ansi(self, renderable) -> str:
        """Render any Rich object to an ANSI string for the history pane."""
        buf = StringIO()
        cols = shutil.get_terminal_size((100, 24)).columns
        c = Console(file=buf, force_terminal=True, width=cols, legacy_windows=False, highlight=False)
        c.print(renderable)
        return buf.getvalue()

    def _setup_input_buffer(self) -> None:
        """Setup the input buffer with file history."""
        history_file = self.config.project_root / ".agentbuild" / "history.txt"
        history_file.parent.mkdir(parents=True, exist_ok=True)

        try:
            hist = FileHistory(str(history_file))
        except Exception:
            hist = InMemoryHistory()

        self.input_buffer = Buffer(
            multiline=True,
            history=hist,
        )

    def _build_application(self) -> Application:
        """Create the full-screen app with scrollable top history + sticky bottom input + help."""
        kb = self._build_key_bindings()
        layout = self._build_layout()
        style = Style.from_dict({
            "status-bar": "bg:#242424 fg:#a0a0a0",
            "status-bar.branch": "fg:#3897f0 bold",
            "status-bar.path": "fg:#a0a0a0",
            "status-bar.model": "fg:#d8a0e0",
            "status-bar.tokens": "fg:#50e0c0",
            "prompt": "bold cyan",
            "mode-label": "fg:#808080",
        })
        return Application(
            layout=layout,
            key_bindings=kb,
            style=style,
            full_screen=True,
            mouse_support=True,
        )

    def _build_key_bindings(self) -> KeyBindings:
        kb = KeyBindings()

        is_approving = Condition(lambda: self.pending_approval is not None)

        @kb.add("enter", filter=~is_approving)
        def _(event):
            buf = self.input_buffer
            text = buf.text
            if text.strip():
                self._handle_user_input(text)
                buf.reset()
            event.app.invalidate()

        @kb.add("left", filter=is_approving)
        @kb.add("up", filter=is_approving)
        def _(event):
            self.approval_selected = "approve"
            self._update_approval_display()

        @kb.add("right", filter=is_approving)
        @kb.add("down", filter=is_approving)
        def _(event):
            self.approval_selected = "deny"
            self._update_approval_display()

        @kb.add("enter", filter=is_approving)
        def _(event):
            approved = (self.approval_selected == "approve")
            pa = self.pending_approval
            if pa:
                pa["approved"] = approved
                if pa.get("event"):
                    pa["event"].set()
            self.input_buffer.reset()
            event.app.invalidate()

        @kb.add("escape", "enter", filter=~is_approving)
        def _(event):
            if event.app.layout.current_buffer == self.input_buffer:
                event.current_buffer.insert_text("\n")

        @kb.add("c-l", filter=~is_approving)
        def _(event):
            self.input_buffer.insert_text("/load ")
            event.app.invalidate()

        @kb.add("c-k", filter=~is_approving)
        def _(event):
            self._handle_user_input("/help")
            event.app.invalidate()

        return kb

    def _build_layout(self):
        # Top status (live tokens etc)
        status_ctrl = FormattedTextControl(text=self._get_status_text)
        status_win = Window(content=status_ctrl, height=1)

        # Scrollable conversation (the main scroll area at top)
        hist_ctrl = FormattedTextControl(
            text=self._get_history_text,
            focusable=False,
            show_cursor=False,
            get_cursor_position=self._get_history_cursor_position,
        )
        self.history_pane = Window(
            content=hist_ctrl,
            wrap_lines=False,
            right_margins=[
                ConditionalMargin(
                    margin=ScrollbarMargin(display_arrows=False),
                    filter=Condition(self._should_show_scrollbar),
                )
            ],
        )

        # Separator line
        separator = Window(height=1, char="─", style="dim")

        # Input row with marker on the left
        marker_ctrl = FormattedTextControl(text=HTML('<ansicyan>›</ansicyan> '))
        marker_win = Window(content=marker_ctrl, width=3, dont_extend_width=True)
        input_ctrl = BufferControl(buffer=self.input_buffer)
        input_win = Window(content=input_ctrl, wrap_lines=True, height=Dimension(min=1, max=5))

        # Mode indicator on the right
        approve_mode = "always-approve" if (self.config.auto_approve_edits and self.config.auto_approve_shell) else "safe-mode"
        mode_text = f"agentbuild · {approve_mode}"
        mode_ctrl = FormattedTextControl(text=HTML(f'<mode-label>{mode_text}</mode-label>'))
        mode_win = Window(content=mode_ctrl, width=len(mode_text) + 2, dont_extend_width=True)

        input_row = VSplit([marker_win, input_win, mode_win])

        # Bottom help text (little space from very bottom)
        help_ctrl = FormattedTextControl(text=self._get_help_text)
        help_win = Window(content=help_ctrl, height=1, style="dim")

        root = HSplit([
            status_win,
            self.history_pane,
            separator,
            input_row,
            help_win,
        ])
        return Layout(root, focused_element=input_win)

    def _get_git_branch(self) -> str:
        try:
            import subprocess
            res = subprocess.run(
                ["git", "branch", "--show-current"],
                cwd=str(self.workspace.root),
                capture_output=True,
                text=True,
                check=True
            )
            return res.stdout.strip()
        except Exception:
            return ""

    def _get_status_text(self):
        try:
            used, total, pct = self.agent.usage
            model = self.agent.model_name
            if len(model) > 18:
                model = model[:15] + "…"

            cols = shutil.get_terminal_size((100, 24)).columns

            left_parts = []
            branch = self._get_git_branch()
            if branch:
                left_parts.append(f"<status-bar.branch>⎇  {branch}</status-bar.branch>")

            try:
                path_str = str(self.workspace.root)
                home = str(Path.home())
                if path_str.startswith(home):
                    path_str = "~" + path_str[len(home):]
            except Exception:
                path_str = self.workspace.root.name
            left_parts.append(f"<status-bar.path>{path_str}</status-bar.path>")

            left_text = "  ".join(left_parts)
            left_raw = f"⚡ {branch}  {path_str}" if branch else f"⚡ {path_str}"

            def _format_tokens(n: int) -> str:
                if n >= 1_000_000:
                    return f"{n/1_000_000:.1f}M".replace(".0M", "M")
                if n >= 1_000:
                    return f"{n/1000:.1f}K".replace(".0K", "K")
                return str(n)

            right_text = (
                f"<status-bar.model>{model}</status-bar.model>  |  "
                f"<status-bar.tokens>{_format_tokens(used)} / {_format_tokens(total)} ({pct:.1f}%)</status-bar.tokens>"
            )
            right_raw = f"{model}  |  {_format_tokens(used)} / {_format_tokens(total)} ({pct:.1f}%)"

            space_len = cols - len(left_raw) - len(right_raw) - 4
            space = " " * max(1, space_len)

            return HTML(f" ⚡ {left_text}{space}{right_text} ")
        except Exception:
            return HTML(" ⚡ <status-bar.branch>agentbuild</status-bar.branch> ")

    def _get_history_cursor_position(self) -> Point:
        blocks = list(self.conversation_blocks) if getattr(self, "conversation_blocks", None) else []
        if getattr(self, "_processing", False):
            blocks.append("status")
        total_lines = sum(len(block.split("\n")) for block in blocks)
        return Point(x=0, y=max(0, total_lines - 1))

    def _get_history_text(self):
        blocks = list(self.conversation_blocks) if getattr(self, "conversation_blocks", None) else []
        if getattr(self, "_processing", False):
            status = getattr(self, "_processing_status", "Agent build wokring on your requst...")
            try:
                t = Text.from_markup(f"[dim]{status}[/dim]")
                ansi_status = self._rich_to_ansi(t).rstrip()
                blocks.append(ansi_status)
            except Exception:
                blocks.append(status)

        if not blocks:
            return ANSI("")
        return ANSI("\n".join(blocks))

    def _get_help_text(self):
        return "Enter send  Opt+Enter new line  Ctrl+L load  Ctrl+K help"

    def _should_show_scrollbar(self) -> bool:
        if not getattr(self, "history_pane", None):
            return False
        ri = self.history_pane.render_info
        if ri:
            return ri.ui_content.line_count > ri.window_height
        return False

    def scroll_history_to_bottom(self):
        if getattr(self, "history_pane", None):
            try:
                self.history_pane.vertical_scroll = 999999
            except Exception:
                pass

    def append_history(self, block: str):
        if block:
            self.conversation_blocks.append(str(block).rstrip())
            if self.app:
                self.scroll_history_to_bottom()
                self.app.invalidate()

    def _format_nice_file_change(self, tool_name: str, content: str) -> str:
        """Produce a clean, semantic diff display without exposing tool names."""
        c = content or ""
        path = None

        # Try to extract path
        for pattern in [
            r"\[OK\] (?:Edited|Wrote) ([^\s(]+)",
            r"for ([^\s]+):",
            r"\+\+\+ b/([^\s]+)",
            r"--- a/([^\s]+)",
        ]:
            m = re.search(pattern, c)
            if m:
                path = m.group(1).strip()
                break
        if not path:
            path = "unknown file"

        # Normalize path separators
        path = path.replace("\\", "/")

        # Extract diff body (tolerant of markdown fences)
        diff_body = c
        for fence in ("```diff", "```"):
            if fence in diff_body:
                try:
                    start = diff_body.find(fence) + len(fence)
                    end = diff_body.find("```", start)
                    if end > start:
                        diff_body = diff_body[start:end].strip()
                        break
                except Exception:
                    pass

        # Parse unified diff if possible
        formatted_lines = []
        old_line_no = 1
        new_line_no = 1
        has_diff_structure = False

        cols = shutil.get_terminal_size((100, 24)).columns

        for line in diff_body.splitlines():
            # Hunk header
            hunk_match = re.match(r"^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@", line)
            if hunk_match:
                old_line_no = int(hunk_match.group(1))
                new_line_no = int(hunk_match.group(2))
                has_diff_structure = True
                continue

            if line.startswith("---") or line.startswith("+++"):
                has_diff_structure = True
                continue

            if line.startswith("-"):
                has_diff_structure = True
                num_str = f"  {old_line_no:<6}  "
                code_content = line[1:]
                combined = f"{num_str}{code_content}"
                padded = combined.ljust(cols - 1)
                t = Text(padded, style="red on #3f1f1f")
                formatted_lines.append(t)
                old_line_no += 1
            elif line.startswith("+"):
                has_diff_structure = True
                num_str = f"  {new_line_no:<6}  "
                code_content = line[1:]
                combined = f"{num_str}{code_content}"
                padded = combined.ljust(cols - 1)
                t = Text(padded, style="green on #1f3f1f")
                formatted_lines.append(t)
                new_line_no += 1
            else:
                code_content = line[1:] if line.startswith(" ") else line
                if has_diff_structure:
                    num_str = f"  {old_line_no:<6}  "
                    combined = f"{num_str}{code_content}"
                    t = Text(combined, style="dim")
                    formatted_lines.append(t)
                old_line_no += 1
                new_line_no += 1

        # Fallback if no diff lines were parsed
        if not has_diff_structure or not formatted_lines:
            body = Text(diff_body or "(no content change details)", style="dim")
            panel = Panel(
                body,
                title=Text(f"Edit {path}", style="bold yellow"),
                border_style="yellow",
                padding=(0, 1),
            )
            return self._rich_to_ansi(panel).rstrip()

        # Build clean output
        res_text = Text()
        res_text.append("\n")
        res_text.append("◆ ", style="dim")
        action = "EDIT"
        has_plus = any(line.startswith("+") for line in diff_body.splitlines() if not line.startswith("+++"))
        has_minus = any(line.startswith("-") for line in diff_body.splitlines() if not line.startswith("---"))
        if has_plus and not has_minus:
            action = "ADD"
        elif has_minus and not has_plus:
            action = "DELETE"

        if action == "ADD":
            res_text.append("Add ", style="bold green")
        elif action == "DELETE":
            res_text.append("Delete ", style="bold red")
        else:
            res_text.append("Edit ", style="bold yellow")

        res_text.append(f"{path}\n\n", style="bold yellow")

        for tl in formatted_lines:
            res_text.append(tl)
            res_text.append("\n")

        res_text.append("      ▼\n", style="dim")

        return self._rich_to_ansi(res_text).rstrip()

    def _get_approval_panel_ansi(self, command: str, selected: str) -> str:
        if selected == "approve":
            opt_approve = "[bold green]● Approve[/]"
            opt_deny = "[dim]○ Deny[/]"
        else:
            opt_approve = "[dim]○ Approve[/]"
            opt_deny = "[bold red]● Deny[/]"

        markup = (
            f"[bold]Command the agent wants to run:[/bold]\n\n"
            f"  [cyan]{command}[/cyan]\n\n"
            f"  {opt_approve}      {opt_deny}\n\n"
            f"[dim]Use ←/→ (or ↑/↓) arrow keys to select, press Enter to confirm.[/dim]"
        )

        panel = Panel(
            Text.from_markup(markup),
            title="[bold yellow]⚠ Shell Command Approval Required[/]",
            border_style="yellow",
            padding=(0, 1),
        )
        return self._rich_to_ansi(panel).rstrip()

    def _update_approval_display(self):
        if self.pending_approval:
            cmd = self.pending_approval["command"]
            ansi = self._get_approval_panel_ansi(cmd, self.approval_selected)
            if self.conversation_blocks:
                self.conversation_blocks[-1] = ansi
            if self.app:
                self.app.invalidate()

    def _shell_approval_handler(self, tool_type: str, command: str):
        """Called by the run_shell tool before execution.

        Shows the exact command and waits for the user to approve interactively.
        """
        if getattr(self.config, "auto_approve_shell", False):
            return True, "auto-approved"

        event = threading.Event()
        self.pending_approval = {
            "type": tool_type,
            "command": command,
            "event": event,
            "approved": None,
        }
        self.approval_selected = "approve"

        ansi = self._get_approval_panel_ansi(command, self.approval_selected)
        self.append_history(ansi)
        self.app.invalidate()

        event.wait(timeout=300)

        pa = self.pending_approval or {}
        approved = pa.get("approved", False)

        if self.conversation_blocks:
            status_text = "[green]Shell command APPROVED[/]" if approved else "[red]Shell command DENIED[/]"
            t = Text.from_markup(f"◆ {status_text}\n  [dim]{command}[/dim]\n")
            self.conversation_blocks[-1] = self._rich_to_ansi(t).rstrip()

        self.pending_approval = None
        self.app.invalidate()

        if approved:
            return True, "approved by user"
        return False, "denied by user"

    def _handle_user_input(self, text: str):
        text = text.strip()
        if not text:
            return



        # Commit user input visibly in the scroll area
        try:
            u = Text.from_markup(f"[cyan]›[/] {escape(text)}")
            self.append_history(self._rich_to_ansi(u).rstrip())
        except Exception:
            self.append_history(f"› {text}")

        # Slash commands (note: some may still direct-print via console)
        cmd_ctx = CommandContext(agent=self.agent, ui=self, args=[], raw_input=text)
        if self.command_registry.handle(text, cmd_ctx):
            self.app.invalidate()
            return

        # Agent turn in background so input stays responsive
        self._processing = True
        self._processing_status = "Agent build wokring on your requst..."
        self.app.invalidate()

        ui = self

        def _bg():
            try:
                from langchain_core.callbacks import BaseCallbackHandler

                class StatusCallback(BaseCallbackHandler):
                    def on_llm_start(self, *args, **kwargs):
                        ui._processing_status = "thinking..."
                        ui.scroll_history_to_bottom()
                        ui.app.invalidate()

                    def on_llm_end(self, *args, **kwargs):
                        ui._processing_status = "Agent build wokring on your requst..."
                        ui.scroll_history_to_bottom()
                        ui.app.invalidate()

                    def on_tool_start(self, *args, **kwargs):
                        ui._processing_status = "Agent build wokring on your requst..."
                        ui.scroll_history_to_bottom()
                        ui.app.invalidate()

                cb = StatusCallback()
                ui.agent.invoke(text, config={"callbacks": [cb]})
                assistant = ui.agent.get_last_ai_content()
                tool_lines = ui.agent.get_recent_tool_activity()

                to_append = []
                if assistant:
                    try:
                        m = Markdown(assistant)
                        to_append.append("\n" + ui._rich_to_ansi(m).rstrip() + "\n")
                    except Exception:
                        to_append.append("\n" + assistant + "\n")

                for line in (tool_lines or []):
                    if any(k in line for k in ("Edited", "Wrote", "edit_file", "apply_search_replace", "write_file", "```diff")):
                        try:
                            if ":" in line:
                                _, content = line.split(":", 1)
                            else:
                                content = line
                            nice = ui._format_nice_file_change("", content)
                            to_append.append(nice)
                        except Exception:
                            pass

                def _deliver():
                    for item in to_append:
                        ui.append_history(item)
                    ui._processing = False
                    ui.app.invalidate()
                try:
                    ui.app.loop.call_soon_threadsafe(_deliver)
                except Exception:
                    for item in to_append:
                        ui.append_history(item)
                    ui._processing = False
            except Exception as ex:
                err_msg = str(ex)
                def _err():
                    try:
                        t = Text.from_markup(f"[red]Error:[/red] {err_msg}")
                        ui.append_history(ui._rich_to_ansi(t).rstrip())
                    except Exception:
                        ui.append_history(f"Error: {err_msg}")
                    ui._processing = False
                    ui.app.invalidate()
                try:
                    ui.app.loop.call_soon_threadsafe(_err)
                except Exception:
                    ui.append_history(f"Error: {err_msg}")
                    ui._processing = False

        threading.Thread(target=_bg, daemon=True).start()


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
            console.print(md)
        except Exception:
            console.print(content)

    def _render_tool_result(self, name: str, content: str) -> None:
        """Render a tool result nicely. For file changes use the clean semantic view."""
        c = (content or "").strip()

        if any(k in c for k in ("Edited", "Wrote", "```diff", "--- a/", "+++ b/")):
            try:
                nice_ansi = self._format_nice_file_change(name, c)
                if getattr(self, "app", None):
                    self.append_history(nice_ansi)
                else:
                    console.print(nice_ansi)
                return
            except Exception:
                pass

        # Fallback for other tools - keep minimal
        short = c[:200].replace("\n", " ")
        if len(c) > 200:
            short += " …"
        console.print(f"[dim]↳ {name}:[/dim] [dim]{escape(short)}[/dim]")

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
        """Run the full TUI.
        Conversation scrolls at the top.
        Input box sticks near the bottom with help text below it.
        """
        try:
            # Clear screen and scrollback buffer at startup
            import sys
            sys.stdout.write("\033[3J\033[H\033[2J")
            sys.stdout.flush()

            self.app.run()
        except (KeyboardInterrupt, EOFError):
            pass
        finally:
            console.print("[dim]Session ended.[/dim]")
def run_console(config: Optional[AgentConfig] = None) -> None:
    """Public entry to launch the console UI."""
    ui = ConsoleUI(config)
    ui.run()
