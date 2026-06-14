import type { BaseMessage } from '@langchain/core/messages';
import { AgentRuntime } from '../../types/agent_runtime.js';
import { CompactResult } from '../../types/agent_lifecycle.js';
import { extractTextContent } from '../../utils/messageContent.js';

export type { CompactResult } from '../../types/agent_lifecycle.js';

const MAX_MESSAGE_CHARS = 1500;
const MAX_TRANSCRIPT_CHARS = 24000;

/**
 * Format older messages into a bounded plain-text transcript for LLM summarization.
 */
function formatMessagesForSummary(messages: BaseMessage[]): string {
  const lines: string[] = [];
  let totalChars = 0;

  for (const msg of messages) {
    const raw = extractTextContent(msg.content).trim();
    if (!raw) continue;

    const clipped = raw.length > MAX_MESSAGE_CHARS ? `${raw.slice(0, MAX_MESSAGE_CHARS)}…` : raw;
    const line = `[${msg.getType()}] ${clipped}`;

    if (totalChars + line.length > MAX_TRANSCRIPT_CHARS) {
      lines.push('[truncated earlier/remaining transcript to fit summary budget]');
      break;
    }

    lines.push(line);
    totalChars += line.length + 1;
  }

  return lines.join('\n');
}

/**
 * Build the summarization prompt for `/compact` and auto-compact.
 */
function buildCompactPrompt(transcript: string, focus?: string): string {
  const focusInstruction = focus
    ? `\nPay special attention to preserving details relevant to: ${focus}`
    : '';

  return (
    'Summarize the following earlier conversation turns concisely so the assistant can continue seamlessly.\n' +
    'Preserve user goals, constraints, key decisions, file paths, symbol names, commands, errors, and current progress.' +
    `${focusInstruction}\n` +
    'Return only the summary with no preamble.\n\n' +
    `<conversation>\n${transcript}\n</conversation>`
  );
}

/**
 * Run conversation compaction — shared by `/compact` and auto-compact before invoke.
 * Uses LLM-powered summarization via `agent.askSideQuestion` with automatic fallback
 * to a deterministic summary if unavailable or if the LLM call fails.
 *
 * @param agent Agent runtime state
 * @param focus Optional focus hint from `/compact <focus>`
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Compaction result
 */
export async function runCompact(agent: AgentRuntime, focus?: string): Promise<CompactResult> {
  const trimmedFocus = focus?.trim() || undefined;
  const canAskLlm = typeof agent.askSideQuestion === 'function';

  const message = await agent.context.compactHistoryAsync(
    canAskLlm
      ? async (messages) => {
          try {
            const transcript = formatMessagesForSummary(messages);
            if (!transcript) return '';
            const prompt = buildCompactPrompt(transcript, trimmedFocus);
            return (await agent.askSideQuestion(prompt)).trim();
          } catch {
            // Fall back to deterministic summary when offline, rate-limited, or over context.
            return '';
          }
        }
      : undefined
  );

  const summary = agent.context.summary();
  return { message, summary, focus: trimmedFocus };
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
export async function maybeAutoCompact(agent: AgentRuntime): Promise<string | null> {
  if (agent.config.autoCompact === false) return null;

  const threshold = agent.config.autoCompactThreshold ?? 0.85;
  if (!agent.context.shouldCompact(threshold)) return null;

  const { message } = await runCompact(agent);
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
