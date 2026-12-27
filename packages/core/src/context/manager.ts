import * as path from 'path';
import { BaseMessage, SystemMessage, HumanMessage } from '@langchain/core/messages';
import { estimateTokens } from '../utils/tokens.js';
import { extractTextContent } from '../utils/messageContent.js';
import { AttachedFile, ContextUsage } from '../types/core.js';
import { buildContextBreakdown, type ContextBreakdown, type ContextCategoryTokens } from './breakdown.js';

/**
 * Context state.
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class ContextState {
  messages: BaseMessage[] = [];
  attachedFiles: Map<string, AttachedFile> = new Map();
  systemPrompt: string = '';
  /** The skills section of `systemPrompt` (guide and catalog), kept so its share can be reported. */
  skillsPrompt: string = '';
  extraContext: string = '';
  /** Estimated tokens for bound tool schemas (not in message history). */
  toolsTokenOverhead: number = 0;

  /**
   * Total tokens estimate.
   * 
   * @param modelHint Model hint
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Total tokens estimate
   */
  totalTokensEstimate(modelHint?: string): number {
    return this.tokenBreakdown(modelHint).reduce((sum, part) => sum + part.tokens, 0);
  }

  /**
   * The same estimate as `totalTokensEstimate`, split by what uses the space. The parts always add
   * up to the total: the system prompt is whatever the prompt text costs beyond its skills section.
   */
  tokenBreakdown(modelHint?: string): ContextCategoryTokens[] {
    const promptTokens = estimateTokens(this.systemPrompt + this.extraContext, modelHint);
    // The skills section is part of the system prompt text; it can never cost more than the whole.
    const skills = Math.min(promptTokens, estimateTokens(this.skillsPrompt, modelHint));
    let files = 0;
    for (const f of this.attachedFiles.values()) files += f.tokenEstimate;
    let messages = 0;
    for (const m of this.messages) messages += estimateMessageTokens(m, modelHint);
    return [
      { id: 'system', tokens: promptTokens - skills },
      { id: 'tools', tokens: this.toolsTokenOverhead },
      { id: 'skills', tokens: skills },
      { id: 'files', tokens: files },
      { id: 'messages', tokens: messages },
    ];
  }
}

/** Token estimate of one message: text parts by their text, each image at a flat cost. */
export function estimateMessageTokens(message: BaseMessage, modelHint?: string): number {
  if (typeof message.content === 'string') return estimateTokens(message.content, modelHint);
  if (!Array.isArray(message.content)) return estimateTokens(JSON.stringify(message.content), modelHint);
  let total = 0;
  for (const part of message.content as Array<Record<string, unknown>>) {
    if (part && typeof part === 'object' && (part.type === 'image_url' || part.type === 'image')) total += 1200;
    else total += estimateTokens(JSON.stringify(part), modelHint);
  }
  return total;
}

/**
 * Context manager.
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class ContextManager {
  contextWindow: number;
  state: ContextState;
  modelHint?: string;

  constructor(contextWindow: number = 128000, modelHint?: string) {
    this.contextWindow = contextWindow;
    this.state = new ContextState();
    this.modelHint = modelHint;
  }

  /**
   * Set system prompt.
   * 
   * @param prompt System prompt
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns void
   */
  setSystemPrompt(prompt: string, skillsSection: string = ''): void {
    this.state.systemPrompt = prompt;
    this.state.skillsPrompt = skillsSection;
  }

  /** Context usage split by category (system prompt, tools, skills, files, messages). */
  getContextBreakdown(): ContextBreakdown {
    return buildContextBreakdown(this.state.tokenBreakdown(this.modelHint), this.contextWindow);
  }

  /**
   * Set tools token overhead.
   * 
   * @param tokens Token overhead
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns void
   */
  setToolsTokenOverhead(tokens: number): void {
    this.state.toolsTokenOverhead = Math.max(0, tokens);
  }

  /**
   * Add message.
   * 
   * @param message Message
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns void
   */
  addMessage(message: BaseMessage): void {
    this.state.messages.push(message);
  }

  /**
   * Attach file.
   * 
   * @param relPath Relative path
   * @param content File content
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Token estimate
   */
  attachFile(relPath: string, content: string): number {
    // Normalize path separators to forward slash
    const normalizedPath = relPath.replace(/\\/g, '/');
    const est = estimateTokens(content, this.modelHint);
    this.state.attachedFiles.set(normalizedPath, {
      path: normalizedPath,
      content,
      tokenEstimate: est
    });
    return est;
  }

  /**
   * Detach file.
   * 
   * @param relPath Relative path
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Boolean indicating if file was detached
   */
  detachFile(relPath: string): boolean {
    const normalizedPath = relPath.replace(/\\/g, '/');
    return this.state.attachedFiles.delete(normalizedPath);
  }

  /**
   * Clear attached files.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  clearAttached(): void {
    this.state.attachedFiles.clear();
  }

  /**
   * Get context for prompt.
   * 
   * @returns Context for prompt
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Context for prompt
   */
  getContextForPrompt(): string {
    const parts: string[] = [];

    // include extra context
    if (this.state.extraContext) {
      parts.push(this.state.extraContext);
    }

    // Include attached files
    if (this.state.attachedFiles.size > 0) {
      parts.push('## Attached Files (read-only reference)');
      for (const [rel, af] of this.state.attachedFiles.entries()) {
        const header = `### ${rel} (~${af.tokenEstimate} tokens)`;
        parts.push(`${header}\n\`\`\`\n${af.content}\n\`\`\``);
      }
    }

    return parts.join('\n\n').trim();
  }

  /**
   * Set context window.
   * 
   * @param contextWindow Context window
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns void
   */
  setContextWindow(contextWindow: number): void {
    this.contextWindow = contextWindow;
  }

  /**
   * Get context usage.
   * 
   * @returns Tuple of (used, total, percent)
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Tuple of (used, total, percent)
   */
  getUsage(): [number, number, number] {
    const detail = this.getContextUsage();
    return [detail.used, detail.total, detail.percent];
  }

  /**
   * Get context usage.
   * 
   * @returns ContextUsage object
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns ContextUsage object
   */
  getContextUsage(): ContextUsage {
    const used = this.state.totalTokensEstimate(this.modelHint);
    const total = this.contextWindow;
    const percent = total > 0 ? Math.min(100, (used / total) * 100) : 0;
    return {
      used,
      total,
      remaining: Math.max(0, total - used),
      percent,
    };
  }

  /**
   * Check if context should be compacted.
   * 
   * @param threshold Threshold percentage
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Boolean indicating if context should be compacted
   */
  shouldCompact(threshold: number = 0.85): boolean {
    const [, , pct] = this.getUsage();
    return pct >= (threshold * 100);
  }

  /**
   * Build a deterministic fallback summary from human requests when no LLM summarizer is used.
   */
  private buildFallbackSummary(messages: BaseMessage[]): string {
    const humanTurns = messages
      .filter(m => m.getType() === 'human')
      .map(m => extractTextContent(m.content))
      .slice(0, 3);
    return 'Key user requests: ' + humanTurns.map(t => t.slice(0, 120)).join('; ');
  }

  /**
   * Replace older messages with a summary SystemMessage while keeping the most recent messages.
   */
  private applyCompaction(summaryBody: string, keep: BaseMessage[]): string {
    const summaryText = `Previous conversation summary (auto-compacted):\n${summaryBody}`;
    this.state.messages = [new SystemMessage({ content: summaryText }), ...keep];
    return 'Compacted older messages into summary.';
  }

  /**
   * FlexCrew compaction — not a LangChain API.
   * Keeps the last 4 messages and replaces older ones with a short summary SystemMessage.
   * 
   * @param summarizer Optional synchronous summarizer function
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns String indicating if history was compacted
   */
  compactHistory(summarizer?: (messages: BaseMessage[]) => string): string {
    if (this.state.messages.length < 6) {
      return 'Not enough history to compact.';
    }

    // Keep last 4 messages, summarize the rest
    const toSummarize = this.state.messages.slice(0, -4);
    const keep = this.state.messages.slice(-4);
    const summaryBody = summarizer
      ? summarizer(toSummarize)
      : this.buildFallbackSummary(toSummarize);

    return this.applyCompaction(summaryBody, keep);
  }

  /**
   * Async variant of compactHistory supporting LLM-based summarization.
   * Falls back to deterministic summary if the summarizer returns empty text.
   *
   * @param summarizer Optional async or sync summarizer function
   * @returns String indicating if history was compacted
   */
  async compactHistoryAsync(
    summarizer?: (messages: BaseMessage[]) => Promise<string> | string
  ): Promise<string> {
    if (this.state.messages.length < 6) {
      return 'Not enough history to compact.';
    }

    // Keep last 4 messages, summarize the rest
    const toSummarize = this.state.messages.slice(0, -4);
    const keep = this.state.messages.slice(-4);

    let summaryBody = '';
    if (summarizer) {
      summaryBody = (await summarizer(toSummarize)).trim();
    }
    if (!summaryBody) {
      summaryBody = this.buildFallbackSummary(toSummarize);
    }

    return this.applyCompaction(summaryBody, keep);
  }

  /**
   * Reset context.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  reset(): void {
    this.state = new ContextState();
    this.state.systemPrompt = this.state.systemPrompt;
  }

  /**
   * Get context summary.
   * 
   * @returns Context summary
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Context summary
   */
  summary(): string {
    const { used, total, remaining, percent } = this.getContextUsage();
    const attached = Array.from(this.state.attachedFiles.keys());
    const msgCount = this.state.messages.length;
    return (
      `Messages: ${msgCount} | ` +
      `Attached files: ${attached.length} | ` +
      `Context: ${used.toLocaleString()} / ${total.toLocaleString()} tokens (${percent.toFixed(1)}%) | ` +
      `Remaining: ${remaining.toLocaleString()}` +
      (attached.length > 0 ? `\n  Attached: ${attached.join(', ')}` : '')
    );
  }
}
