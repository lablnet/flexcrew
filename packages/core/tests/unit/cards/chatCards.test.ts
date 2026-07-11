import { describe, expect, it } from 'vitest';
import { CHAT_CARD_LANGUAGE, CONTEXT_USAGE_CARD, encodeChatCard, parseChatCard } from '../../../src/services/cards/chatCards.js';

const body = (block: string) => block.split('\n').slice(1, -1).join('\n');

describe('chat cards', () => {
  it('round-trips a card through a fenced block', () => {
    const block = encodeChatCard(CONTEXT_USAGE_CARD, { total: 100, categories: [] });
    expect(block.startsWith(`\`\`\`${CHAT_CARD_LANGUAGE}\n`)).toBe(true);
    expect(block.endsWith('\n```')).toBe(true);
    expect(parseChatCard(CHAT_CARD_LANGUAGE, body(block))).toEqual({ type: CONTEXT_USAGE_CARD, data: { total: 100, categories: [] } });
  });

  it('refuses to encode unknown or oversized cards', () => {
    expect(() => encodeChatCard('approve-everything', {})).toThrow(/Unknown card type/);
    expect(() => encodeChatCard(CONTEXT_USAGE_CARD, { text: 'x'.repeat(30_000) })).toThrow(/too large/);
  });

  it('treats anything else as an ordinary code block', () => {
    expect(parseChatCard('json', '{"type":"context-usage","data":{}}')).toBeNull();
    expect(parseChatCard(undefined, '{}')).toBeNull();
    expect(parseChatCard(CHAT_CARD_LANGUAGE, 'not json')).toBeNull();
    expect(parseChatCard(CHAT_CARD_LANGUAGE, '[]')).toBeNull();
    expect(parseChatCard(CHAT_CARD_LANGUAGE, 'null')).toBeNull();
    expect(parseChatCard(CHAT_CARD_LANGUAGE, '{"type":"approve-everything","data":{}}')).toBeNull();
    expect(parseChatCard(CHAT_CARD_LANGUAGE, '{"type":42}')).toBeNull();
    expect(parseChatCard(CHAT_CARD_LANGUAGE, `{"type":"context-usage","data":"${'x'.repeat(30_000)}"}`)).toBeNull();
  });
});
