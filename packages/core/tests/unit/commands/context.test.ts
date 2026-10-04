import { describe, expect, it } from 'vitest';
import { HumanMessage } from '@langchain/core/messages';
import { ContextCommand } from '../../../src/commands/context.js';
import { ContextManager } from '../../../src/context/manager.js';
import { parseContextBreakdown } from '../../../src/context/breakdown.js';
import { parseUsageTotals } from '../../../src/services/budget/usageBudget.js';
import { CHAT_CARD_LANGUAGE, CONTEXT_USAGE_CARD, parseChatCard } from '../../../src/services/cards/chatCards.js';

function agent() {
  const context = new ContextManager(8000, 'gpt-4');
  context.setSystemPrompt('You are a coding agent.');
  context.setToolsTokenOverhead(500);
  context.addMessage(new HumanMessage('hello there'));
  return { context, getContextSummary: () => 'summary line', budget: { inputTokens: 900, outputTokens: 100, spentUsd: 0.0123 } };
}

describe('/context', () => {
  it('prints a per-category table in the terminal', async () => {
    const text = await new ContextCommand().execute({ agent: agent(), ui: {}, args: [], rawInput: '/context' });
    expect(text).toContain('summary line');
    for (const label of ['System prompt', 'Tools', 'Skills', 'Attached files', 'Messages', 'Free']) expect(text).toContain(label);
    expect(text).toMatch(/Tools\s+500/);
    expect(text).toContain('8,000');
    expect(text).toContain('Used by this chat so far');
    expect(text).toContain('1,000 tokens · about $0.01');
  });

  it('returns a card for hosts that draw cards', async () => {
    const instance = agent();
    const block = await new ContextCommand().execute({ agent: instance, ui: { supportsCards: true }, args: [], rawInput: '/context' });
    const card = parseChatCard(CHAT_CARD_LANGUAGE, block.split('\n').slice(1, -1).join('\n'));
    expect(card?.type).toBe(CONTEXT_USAGE_CARD);
    expect(parseContextBreakdown(card!.data)).toEqual(instance.context.getContextBreakdown());
    expect(parseUsageTotals((card!.data as { usage: unknown }).usage)).toEqual({ tokens: 1000, usd: 0.0123 });
    for (const bad of [null, 'x', {}, { tokens: -1, usd: 0 }, { tokens: 1, usd: NaN }, { tokens: '1', usd: 0 }]) expect(parseUsageTotals(bad)).toBeNull();
  });

  it('shows the chat\'s tracked total when the host keeps one, not this run\'s estimate', async () => {
    // After a restart the agent's own estimate is zero again; the chat's total is not.
    const restarted = { ...agent(), budget: { inputTokens: 0, outputTokens: 0, spentUsd: 0 }, scope: { sessionUsage: () => ({ tokens: 250_000, usd: 1.5 }) } };
    const text = await new ContextCommand().execute({ agent: restarted, ui: {}, args: [], rawInput: '/context' });
    expect(text).toContain('250,000 tokens · about $1.50');
    const block = await new ContextCommand().execute({ agent: restarted, ui: { supportsCards: true }, args: [], rawInput: '/context' });
    const card = parseChatCard(CHAT_CARD_LANGUAGE, block.split('\n').slice(1, -1).join('\n'));
    expect(parseUsageTotals((card!.data as { usage: unknown }).usage)).toEqual({ tokens: 250_000, usd: 1.5 });
  });
});

