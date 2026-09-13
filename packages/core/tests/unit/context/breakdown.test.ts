import { describe, expect, it } from 'vitest';
import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { ContextManager } from '../../../src/context/manager.js';
import { buildContextBreakdown, formatContextBreakdown, parseContextBreakdown } from '../../../src/context/breakdown.js';

describe('context breakdown', () => {
  it('splits usage by category and always adds up to the total estimate', () => {
    const mgr = new ContextManager(10_000, 'gpt-4');
    const skills = 'Skill catalog: pdf, docx, xlsx. '.repeat(10);
    mgr.setSystemPrompt(`You are a coding agent. ${'Rules. '.repeat(40)}\n\n${skills}`, skills);
    mgr.setToolsTokenOverhead(700);
    mgr.state.extraContext = 'Project notes.';
    mgr.attachFile('src/a.ts', 'export const a = 1;\n'.repeat(20));
    mgr.addMessage(new HumanMessage('Fix the login bug'));
    mgr.addMessage(new AIMessage('Done. I changed the handler.'));
    mgr.addMessage(new HumanMessage({ content: [{ type: 'text', text: 'see image' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }] }));

    const breakdown = mgr.getContextBreakdown();
    const byId = Object.fromEntries(breakdown.categories.map(c => [c.id, c.tokens]));
    expect(breakdown.categories.map(c => c.id)).toEqual(['system', 'tools', 'skills', 'files', 'messages']);
    expect(byId.tools).toBe(700);
    expect(byId.skills).toBeGreaterThan(0);
    expect(byId.system).toBeGreaterThan(0);
    expect(byId.files).toBeGreaterThan(0);
    expect(byId.messages).toBeGreaterThan(1200);

    const usage = mgr.getContextUsage();
    expect(breakdown.used).toBe(usage.used);
    expect(breakdown.categories.reduce((sum, c) => sum + c.tokens, 0)).toBe(usage.used);
    expect(breakdown.total).toBe(10_000);
    expect(breakdown.remaining).toBe(usage.remaining);
    expect(breakdown.percent).toBeCloseTo(usage.percent, 6);
  });

  it('reports no skills share when the prompt has none', () => {
    const mgr = new ContextManager(1000);
    mgr.setSystemPrompt('You are Finance.');
    const byId = Object.fromEntries(mgr.getContextBreakdown().categories.map(c => [c.id, c.tokens]));
    expect(byId.skills).toBe(0);
    expect(byId.system).toBeGreaterThan(0);
  });

  it('never reports a negative system share', () => {
    const mgr = new ContextManager(1000);
    mgr.setSystemPrompt('short', 'a much longer skills text than the prompt itself '.repeat(5));
    const breakdown = mgr.getContextBreakdown();
    expect(breakdown.categories.every(c => c.tokens >= 0)).toBe(true);
    expect(breakdown.used).toBe(mgr.getContextUsage().used);
  });

  it('caps percentages and handles a zero window', () => {
    const over = buildContextBreakdown([{ id: 'messages', tokens: 500 }], 100);
    expect(over.percent).toBe(100);
    expect(over.remaining).toBe(0);
    const zero = buildContextBreakdown([{ id: 'messages', tokens: 5 }], 0);
    expect(zero.percent).toBe(0);
    expect(zero.categories.every(c => c.percent === 0)).toBe(true);
  });

  it('formats a table with a Free row', () => {
    const text = formatContextBreakdown(buildContextBreakdown([{ id: 'system', tokens: 1000 }, { id: 'messages', tokens: 3000 }], 8000));
    expect(text).toContain('System prompt');
    expect(text).toMatch(/Messages\s+3,000\s+37\.5%/);
    expect(text).toMatch(/Free\s+4,000\s+50\.0%/);
  });

  it('rebuilds a breakdown from card data and rejects malformed data', () => {
    const original = buildContextBreakdown([{ id: 'system', tokens: 10 }, { id: 'messages', tokens: 30 }], 100);
    expect(parseContextBreakdown(JSON.parse(JSON.stringify(original)))).toEqual(original);
    // Totals are recomputed, so a forged "used" cannot disagree with the rows.
    expect(parseContextBreakdown({ ...original, used: 1, percent: 99 })!.used).toBe(40);
    for (const bad of [null, 'x', {}, { total: -1, categories: [] }, { total: 10, categories: 'x' },
      { total: 10, categories: [{ id: 'secrets', tokens: 1 }] }, { total: 10, categories: [{ id: 'system', tokens: -5 }] },
      { total: 10, categories: [{ id: 'system', tokens: 1 }, { id: 'system', tokens: 2 }] }, { total: Infinity, categories: [] },
      { total: 10, categories: [null] }]) {
      expect(parseContextBreakdown(bad)).toBeNull();
    }
  });
});
