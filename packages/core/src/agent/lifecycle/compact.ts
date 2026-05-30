import { AgentRuntime } from '../../types/agent_runtime.js';
import { CompactResult } from '../../types/agent_lifecycle.js';

export type { CompactResult } from '../../types/agent_lifecycle.js';

/**
 * Run conversation compaction — shared by `/compact` and auto-compact before invoke.
 * Uses ContextManager.compactHistory() (FlexCrew logic, not a LangChain API).
 *
 * @param agent Agent runtime state
 * @param focus Optional focus hint from `/compact <focus>`
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Compaction result
 */
export function runCompact(agent: AgentRuntime, focus?: string): CompactResult {
  const message = agent.context.compactHistory();
  const summary = agent.context.summary();
  return { message, summary, focus: focus?.trim() || undefined };
}

/**
 * Auto-compact when context usage crosses the configured threshold.
 * Delegates to runCompact() — same path as the `/compact` slash command.
 *
 * @param agent Agent runtime state
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Compaction result message, or null if no compaction ran
 */
export function maybeAutoCompact(agent: AgentRuntime): string | null {
  if (agent.config.autoCompact === false) return null;

  const threshold = agent.config.autoCompactThreshold ?? 0.85;
  if (!agent.context.shouldCompact(threshold)) return null;

  const { message } = runCompact(agent);
  if (message === 'Not enough history to compact.') return null;
  return message;
}

/**
 * Format compact output for slash-command UI (TUI / desktop).
 *
 * @param result Compaction result
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Formatted compact result
 */
export function formatCompactResult(result: CompactResult): string {
  const focusNote = result.focus ? `\n[dim]Focus hint: ${result.focus}[/dim]` : '';
  const isMinimal = result.message === 'Not enough history to compact.';
  const color = isMinimal ? 'yellow' : 'green';
  const detail = isMinimal ? ' (requires at least 6 messages in conversation)' : '';
  return `[${color}]${result.message}${detail}[/${color}]\n\n${result.summary}${focusNote}`;
}
