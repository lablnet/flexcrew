import { describe, it, expect } from 'vitest';
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import { ContextManager } from '../../../src/context/manager.js';

describe('ContextManager', () => {
  it('attaches and detaches files with token estimates', () => {
    const mgr = new ContextManager(10000, 'gpt-4');
    const est = mgr.attachFile('src/a.ts', 'export const a = 1;');
    expect(est).toBeGreaterThan(0);
    expect(mgr.state.attachedFiles.has('src/a.ts')).toBe(true);
    expect(mgr.detachFile('src/a.ts')).toBe(true);
    expect(mgr.state.attachedFiles.size).toBe(0);
  });

  it('normalizes windows paths when attaching', () => {
    const mgr = new ContextManager();
    mgr.attachFile('src\\b.ts', 'content');
    expect(mgr.state.attachedFiles.has('src/b.ts')).toBe(true);
  });

  it('builds context prompt from attached files', () => {
    const mgr = new ContextManager();
    mgr.state.extraContext = 'Project notes here.';
    mgr.attachFile('lib/util.ts', 'export function util() {}');

    const prompt = mgr.getContextForPrompt();
    expect(prompt).toContain('Project notes here.');
    expect(prompt).toContain('## Attached Files');
    expect(prompt).toContain('lib/util.ts');
    expect(prompt).toContain('export function util()');
  });

  it('computes usage percentage and remaining tokens', () => {
    const mgr = new ContextManager(1000);
    mgr.setSystemPrompt('x'.repeat(500));
    const [used, total, pct] = mgr.getUsage();
    expect(total).toBe(1000);
    expect(used).toBeGreaterThan(0);
    expect(pct).toBeGreaterThan(0);
    expect(pct).toBeLessThanOrEqual(100);

    const detail = mgr.getContextUsage();
    expect(detail.remaining).toBe(total - used);
    expect(detail.percent).toBe(pct);
  });

  it('detects when compaction threshold is reached', () => {
    const mgr = new ContextManager(100);
    mgr.setSystemPrompt('x'.repeat(200));
    expect(mgr.shouldCompact(0.5)).toBe(true);
  });

  it('refuses compaction with too few messages', () => {
    const mgr = new ContextManager();
    for (let i = 0; i < 4; i++) {
      mgr.addMessage(new HumanMessage({ content: `msg ${i}` }));
    }
    expect(mgr.compactHistory()).toBe('Not enough history to compact.');
  });

  it('compacts older messages and keeps recent ones', () => {
    const mgr = new ContextManager();
    for (let i = 0; i < 8; i++) {
      mgr.addMessage(i % 2 === 0
        ? new HumanMessage({ content: `human ${i}` })
        : new AIMessage({ content: `ai ${i}` }));
    }

    const result = mgr.compactHistory((msgs) => `summarized ${msgs.length} messages`);
    expect(result).toContain('Compacted');
    expect(mgr.state.messages.length).toBe(5);
    expect(String(mgr.state.messages[0].content)).toContain('summarized 4 messages');
  });

  it('compacts older messages asynchronously and falls back on empty summary', async () => {
    const mgr = new ContextManager();
    for (let i = 0; i < 8; i++) {
      mgr.addMessage(i % 2 === 0
        ? new HumanMessage({ content: `human ${i}` })
        : new AIMessage({ content: `ai ${i}` }));
    }

    const result = await mgr.compactHistoryAsync(async (msgs) => `llm summarized ${msgs.length}`);
    expect(result).toContain('Compacted');
    expect(mgr.state.messages.length).toBe(5);
    expect(String(mgr.state.messages[0].content)).toContain('llm summarized 4');

    // Re-populate and test empty summarizer fallback
    const mgr2 = new ContextManager();
    for (let i = 0; i < 6; i++) {
      mgr2.addMessage(new HumanMessage({ content: `request ${i}` }));
    }
    await mgr2.compactHistoryAsync(async () => '   ');
    expect(String(mgr2.state.messages[0].content)).toContain('Key user requests:');
  });

  it('formats summary with message and attachment counts', () => {
    const mgr = new ContextManager(128000);
    mgr.addMessage(new HumanMessage({ content: 'hi' }));
    mgr.attachFile('a.ts', 'code');
    const summary = mgr.summary();
    expect(summary).toContain('Messages: 1');
    expect(summary).toContain('Attached files: 1');
    expect(summary).toContain('a.ts');
  });
});