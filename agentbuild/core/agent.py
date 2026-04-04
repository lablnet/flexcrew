"""CodingAgent powered by LangGraph.

Uses prebuilt ReAct style agent for reliability and easy tool use.
Easily swappable to custom StateGraph for more advanced flows (multi-agent, human-in-loop, etc).
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from langchain_core.messages import SystemMessage
from langgraph.prebuilt import create_react_agent

from agentbuild.core.config import AgentConfig
from agentbuild.core.context import ContextManager
from agentbuild.core.workspace import Workspace
from agentbuild.llm.factory import create_chat_model, get_model_display_name
from agentbuild.tools import ALL_TOOLS, configure_tools
from agentbuild.tools.memory_tools import load_project_memory


class CodingAgent:
    """High-level agent wrapper. Reusable from CLI, tests, or future UIs."""

    def __init__(self, config: Optional[AgentConfig] = None, workspace: Optional[Workspace] = None):
        self.config = config or AgentConfig()
        self.workspace = workspace or Workspace(self.config.project_root, self.config.respect_gitignore)

        # Bind workspace to tools (important!)
        configure_tools(self.workspace)

        self.llm = create_chat_model(self.config)
        self.model_name = get_model_display_name(self.llm)

        self.context = ContextManager(context_window=self.config.context_window)

        # Build the LangGraph agent
        system_prompt = self._build_system_prompt()
        self.context.set_system_prompt(system_prompt)

        # create_react_agent expects tools + model + optional prompt
        self.graph = create_react_agent(
            model=self.llm,
            tools=ALL_TOOLS,
            # We inject context via initial state messages instead of static prompt for flexibility
            prompt=system_prompt,
        )

        # Automatically attach project memory if present
        self._load_initial_memory()

    def _build_system_prompt(self) -> str:
        base = (
            "You are AgentBuild, a highly capable coding and software engineering assistant running in a terminal.\n"
            "You have full access to the current project via powerful tools.\n\n"
            "Core principles:\n"
            "1. Explore before editing — use list_files, text_search, filename_search, symbol_search, read_file, project_tree, git_diff.\n"
            "2. Make the smallest correct change. Prefer edit_file or apply_search_replace over write_file.\n"
            "3. When doing complex changes, call propose_edit first so the user sees a diff preview.\n"
            "4. Respect .gitignore and never touch ignored paths unless explicitly asked.\n"
            "5. Use git tools (git_status, git_diff, git_add, git_commit) to understand and record changes.\n"
            "6. For searches, choose the right tool:\n"
            "   - Local codebase: text_search, symbol_search, filename_search, glob_find\n"
            "   - External knowledge: web_search (uses cheap DuckDuckGo by default)\n"
            "7. If a command may be destructive, the UI will usually confirm — be clear about intent.\n\n"
            "Available tools include: full file system + git, multiple local search adapters, web search (pluggable), "
            "precise editing, shell, and project memory (AGENT.md style).\n"
        )
        return base

    def _load_initial_memory(self) -> None:
        mem = load_project_memory(self.workspace)
        if mem:
            # Attach to context so it is visible on every turn
            self.context.state.extra_context = mem
            # Also attach the memory file itself if we can locate it
            for name in ["AGENT.md", "CLAUDE.md", "AGENTS.md"]:
                p = self.workspace.root / name
                if p.exists():
                    try:
                        content = p.read_text(encoding="utf-8", errors="ignore")
                        self.context.attach_file(name, content[:15000])
                    except Exception:
                        pass
                    break

    def invoke(
        self,
        user_input: str,
        attached_context: Optional[str] = None,
        max_tool_calls: int = 25,
        config: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Run one turn of the agent.

        Returns the final state dict from LangGraph.
        """
        # Prepare current messages for this turn
        messages: List[Any] = []

        # Inject fresh context block if any files or notes attached
        context_block = self.context.get_context_for_prompt()
        if attached_context:
            context_block = (context_block + "\n\n" + attached_context).strip()

        if context_block:
            messages.append(SystemMessage(content=f"Current project context:\n{context_block}"))

        # Include previous messages for continuity (LangGraph manages truncation in advanced setups)
        messages.extend(self.context.state.messages)

        # The new user message
        messages.append({"role": "user", "content": user_input})

        # Invoke the graph
        run_config = config or {}
        run_config.setdefault("recursion_limit", max_tool_calls + 10)
        result = self.graph.invoke(
            {"messages": messages},
            run_config,
        )

        # Sync messages back into our ContextManager for UI + token tracking
        new_messages = result.get("messages", [])
        # Update internal state with all returned messages (keeps tool calls etc)
        self.context.state.messages = new_messages

        return result

    async def ainvoke(self, user_input: str, **kwargs) -> Dict[str, Any]:
        """Async version."""
        # Similar but use ainvoke on graph. For simplicity sync is primary now.
        return self.invoke(user_input, **kwargs)

    def get_context_summary(self) -> str:
        return self.context.summary()

    def reset(self) -> None:
        self.context.reset()

    def get_last_ai_content(self) -> str:
        """Return the text content of the most recent AIMessage."""
        for m in reversed(self.context.state.messages):
            if getattr(m, "type", None) == "ai" or "AIMessage" in str(type(m)):
                content = getattr(m, "content", "")
                if isinstance(content, list):  # multimodal etc
                    content = "\n".join(str(c) for c in content)
                return str(content) if content else ""
        return ""

    def get_recent_tool_activity(self, limit: int = 5) -> list[str]:
        """Return descriptions of recent tool results (full content when reasonable)."""
        out = []
        for m in self.context.state.messages[-10:]:
            if getattr(m, "type", None) == "tool" or "ToolMessage" in str(type(m)):
                name = getattr(m, "name", getattr(m, "tool", "tool"))
                content = str(getattr(m, "content", ""))
                # Keep full content for diffs/edits; truncate only very long noise
                if len(content) > 2000:
                    content = content[:2000] + "\n... [truncated]"
                out.append(f"{name}: {content}")
        return out[-limit:]

    def attach_file_content(self, rel_path: str, content: str) -> int:
        """Attach file to persistent context (like loading into sidebar)."""
        return self.context.attach_file(rel_path, content)

    @property
    def usage(self) -> tuple:
        return self.context.get_usage()
