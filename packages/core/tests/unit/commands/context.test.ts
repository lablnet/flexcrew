import { describe, expect, it } from 'vitest';
import { HumanMessage } from '@langchain/core/messages';
import { ContextCommand } from '../../../src/commands/context.js';
import { ContextManager } from '../../../src/context/manager.js';
import { parseContextBreakdown } from '../../../src/context/breakdown.js';
import { CHAT_CARD_LANGUAGE, CONTEXT_USAGE_CARD, parseChatCard } from '../../../src/services/cards/chatCards.js';

function agent() {
  const context = new ContextManager(8000, 'gpt-4');
  context.setSystemPrompt('You are a coding agent.');
  context.setToolsTokenOverhead(500);
  context.addMessage(new HumanMessage('hello there'));
  return { context, getContextSummary: () => 'summary line' };
}

describe('/context', () => {
  it('prints a per-category table in the terminal', async () => {
    const text = await new ContextCommand().execute({ agent: agent(), ui: {}, args: [], rawInput: '/context' });
    expect(text).toContain('summary line');
    for (const label of ['System prompt', 'Tools', 'Skills', 'Attached files', 'Messages', 'Free']) expect(text).toContain(label);
    expect(text).toMatch(/Tools\s+500/);
    expect(text).toContain('8,000');
  });

  it('returns a card for hosts that draw cards', async () => {
    const instance = agent();
    const block = await new ContextCommand().execute({ agent: instance, ui: { supportsCards: true }, args: [], rawInput: '/context' });
    const card = parseChatCard(CHAT_CARD_LANGUAGE, block.split('\n').slice(1, -1).join('\n'));
    expect(card?.type).toBe(CONTEXT_USAGE_CARD);
    expect(parseContextBreakdown(card!.data)).toEqual(instance.context.getContextBreakdown());
  });
});
