import * as path from 'path';
import { BaseMessage, SystemMessage, HumanMessage } from '@langchain/core/messages';
import { estimateTokens } from '../utils/tokens.js';

export interface AttachedFile {
  path: string;
  content: string;
  tokenEstimate: number;
}

export class ContextState {
  messages: BaseMessage[] = [];
  attachedFiles: Map<string, AttachedFile> = new Map();
  systemPrompt: string = '';
  extraContext: string = '';

  totalTokensEstimate(modelHint?: string): number {
    let total = estimateTokens(this.systemPrompt + this.extraContext, modelHint);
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

  getUsage(): [number, number, number] {
    const used = this.state.totalTokensEstimate(this.modelHint);
    const total = this.contextWindow;
    const pct = total > 0 ? Math.min(100, (used / total) * 100) : 0;
    return [used, total, pct];
  }

  shouldCompact(threshold: number = 0.85): boolean {
    const [, , pct] = this.getUsage();
    return pct >= (threshold * 100);
  }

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
    const [used, total, pct] = this.getUsage();
    const attached = Array.from(this.state.attachedFiles.keys());
    const msgCount = this.state.messages.length;
    return (
      `Messages: ${msgCount} | ` +
      `Attached files: ${attached.length} | ` +
      `Context: ${used.toLocaleString()} / ${total.toLocaleString()} tokens (${pct.toFixed(1)}%)` +
      (attached.length > 0 ? `\n  Attached: ${attached.join(', ')}` : '')
    );
  }
}
