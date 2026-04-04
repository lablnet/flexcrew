"""Context window management, attached resources, token estimation, and compaction strategies.

Reusable across sessions and UIs.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage

from agentbuild.utils.tokens import estimate_tokens


@dataclass
class AttachedFile:
    """A file explicitly loaded into the agent context."""
    path: Path
    content: str
    token_estimate: int


@dataclass
class ContextState:
    """Snapshot of what is currently contributing to the LLM context."""
    messages: List[BaseMessage] = field(default_factory=list)
    attached_files: Dict[str, AttachedFile] = field(default_factory=dict)  # key = relative str
    system_prompt: str = ""
    extra_context: str = ""  # freeform notes, summaries, project memory etc.

    def total_tokens_estimate(self) -> int:
        total = estimate_tokens(self.system_prompt + self.extra_context)
        for f in self.attached_files.values():
            total += f.token_estimate
        for m in self.messages:
            total += estimate_tokens(getattr(m, "content", "") or "")
        return total


class ContextManager:
    """Manages conversation + attached file context with visibility into window usage."""

    def __init__(self, context_window: int = 128_000):
        self.context_window = context_window
        self.state = ContextState()

    def set_system_prompt(self, prompt: str) -> None:
        self.state.system_prompt = prompt

    def add_message(self, message: BaseMessage) -> None:
        self.state.messages.append(message)

    def attach_file(self, rel_path: str, content: str) -> int:
        """Attach file content explicitly (for @mentions or /load). Returns estimated tokens."""
        est = estimate_tokens(content)
        self.state.attached_files[rel_path] = AttachedFile(
            path=Path(rel_path), content=content, token_estimate=est
        )
        return est

    def detach_file(self, rel_path: str) -> bool:
        return self.state.attached_files.pop(rel_path, None) is not None

    def clear_attached(self) -> None:
        self.state.attached_files.clear()

    def get_context_for_prompt(self) -> str:
        """Build additional context block to prepend or inject into system/human messages."""
        parts: List[str] = []

        if self.state.extra_context:
            parts.append(self.state.extra_context)

        if self.state.attached_files:
            parts.append("## Attached Files (read-only reference)")
            for rel, af in self.state.attached_files.items():
                header = f"### {rel} (~{af.token_estimate} tokens)"
                parts.append(f"{header}\n```\n{af.content}\n```")

        return "\n\n".join(parts).strip()

    def get_usage(self) -> Tuple[int, int, float]:
        """Return (used, total, percent)."""
        used = self.state.total_tokens_estimate()
        total = self.context_window
        pct = min(100.0, (used / total * 100) if total > 0 else 0)
        return used, total, pct

    def should_compact(self, threshold: float = 0.85) -> bool:
        _, _, pct = self.get_usage()
        return pct >= (threshold * 100)

    def compact_history(self, summarizer: Optional[callable] = None) -> str:
        """Very naive compaction: summarize older messages. In real use replace with LLM summarizer."""
        if len(self.state.messages) < 6:
            return "Not enough history to compact."

        # Keep last 4 messages, summarize the rest
        to_summarize = self.state.messages[:-4]
        keep = self.state.messages[-4:]

        summary_text = "Previous conversation summary (auto-compacted):\n"
        if summarizer:
            summary_text += summarizer(to_summarize)
        else:
            # Cheap extractive summary
            user_turns = [m.content for m in to_summarize if isinstance(m, HumanMessage)][:3]
            summary_text += "Key user requests: " + "; ".join(str(u)[:120] for u in user_turns)

        self.state.messages = [SystemMessage(content=summary_text)] + keep
        return "Compacted older messages into summary."

    def reset(self) -> None:
        self.state = ContextState(system_prompt=self.state.system_prompt)

    def summary(self) -> str:
        used, total, pct = self.get_usage()
        attached = list(self.state.attached_files.keys())
        msg_count = len(self.state.messages)
        return (
            f"Messages: {msg_count} | "
            f"Attached files: {len(attached)} | "
            f"Context: {used:,} / {total:,} tokens ({pct:.1f}%)"
            + (f"\n  Attached: {', '.join(attached)}" if attached else "")
        )
