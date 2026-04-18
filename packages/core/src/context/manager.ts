import * as path from 'path';
import { BaseMessage, SystemMessage, HumanMessage } from '@langchain/core/messages';
import { estimateTokens } from '../utils/tokens.js';
import { AttachedFile, ContextUsage } from '../types/core.js';

export class ContextState {
  messages: BaseMessage[] = [];
  attachedFiles: Map<string, AttachedFile> = new Map();
  systemPrompt: string = '';
  extraContext: string = '';
  /** Estimated tokens for bound tool schemas (not in message history). */
  toolsTokenOverhead: number = 0;

  totalTokensEstimate(modelHint?: string): number {
    let total = this.toolsTokenOverhead;
    total += estimateTokens(this.systemPrompt + this.extraContext, modelHint);
    for (const f of this.attachedFiles.values()) {
      total += f.tokenEstimate;
    }
    for (const m of this.messages) {
      const contentStr = typeof m.content === 'string' 
        ? m.content 
        : JSON.stringify(m.content);
      total += estimateTokens(contentStr, modelHint);
    }
    return total;
  }
}

export class ContextManager {
  contextWindow: number;
  state: ContextState;
  modelHint?: string;

  constructor(contextWindow: number = 128000, modelHint?: string) {
    this.contextWindow = contextWindow;
    this.state = new ContextState();
    this.modelHint = modelHint;
  }

  setSystemPrompt(prompt: string): void {
    this.state.systemPrompt = prompt;
  }

  setToolsTokenOverhead(tokens: number): void {
    this.state.toolsTokenOverhead = Math.max(0, tokens);
  }

  addMessage(message: BaseMessage): void {
    this.state.messages.push(message);
  }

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

  detachFile(relPath: string): boolean {
    const normalizedPath = relPath.replace(/\\/g, '/');
    return this.state.attachedFiles.delete(normalizedPath);
  }

  clearAttached(): void {
    this.state.attachedFiles.clear();
  }

  getContextForPrompt(): string {
    const parts: string[] = [];

    if (this.state.extraContext) {
      parts.push(this.state.extraContext);
    }

    if (this.state.attachedFiles.size > 0) {
      parts.push('## Attached Files (read-only reference)');
      for (const [rel, af] of this.state.attachedFiles.entries()) {
        const header = `### ${rel} (~${af.tokenEstimate} tokens)`;
        parts.push(`${header}\n\`\`\`\n${af.content}\n\`\`\``);
      }
    }

    return parts.join('\n\n').trim();
  }

  setContextWindow(contextWindow: number): void {
    this.contextWindow = contextWindow;
  }

  getUsage(): [number, number, number] {
    const detail = this.getContextUsage();
    return [detail.used, detail.total, detail.percent];
  }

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

  shouldCompact(threshold: number = 0.85): boolean {
    const [, , pct] = this.getUsage();
    return pct >= (threshold * 100);
  }

  /**
   * AgentBuild compaction — not a LangChain API.
   * Keeps the last 4 messages and replaces older ones with a short summary SystemMessage.
   */
  compactHistory(summarizer?: (messages: BaseMessage[]) => string): string {
    if (this.state.messages.length < 6) {
      return 'Not enough history to compact.';
    }

    // Keep last 4 messages, summarize the rest
    const toSummarize = this.state.messages.slice(0, -4);
    const keep = this.state.messages.slice(-4);

    let summaryText = 'Previous conversation summary (auto-compacted):\n';
    if (summarizer) {
      summaryText += summarizer(toSummarize);
    } else {
      // Extract human queries
      const humanTurns = toSummarize
        .filter(m => m.getType() === 'human')
        .map(m => String(m.content))
        .slice(0, 3);
      summaryText += 'Key user requests: ' + humanTurns.map(t => t.slice(0, 120)).join('; ');
    }

    this.state.messages = [new SystemMessage({ content: summaryText }), ...keep];
    return 'Compacted older messages into summary.';
  }

  reset(): void {
    this.state = new ContextState();
    this.state.systemPrompt = this.state.systemPrompt;
  }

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
