import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../../../shared/types.js';
import { joinLiveItems, mergeLiveMessages } from './liveMessages.js';

const paste = ['Repeated review', 'file:///' + 'long-path/'.repeat(100), ...Array(30).fill('Detail')].join('\n');

function user(id: string, content = paste): ChatMessage {
  return { id, content, role: 'user', kind: 'text', timestamp: '2026-11-19T00:00:00.000Z' };
}

function activity(id: string): ChatMessage {
  return { ...user(id, 'Reading files'), role: 'activity' };
}

describe('live transcript during generation', () => {
  it('shows a new long paste before any response or persisted state arrives', () => {
    const sent = user('new');
    expect(mergeLiveMessages([], [sent])).toEqual([sent]);
  });

  it('shows a repeated paste as a new message while saved history still has the earlier turn', () => {
    const earlier = user('earlier');
    const sent = user('new');
    expect(mergeLiveMessages([earlier, activity('earlier-tool')], [sent, activity('new-tool')])
      .map(message => message.id)).toEqual(['earlier', 'earlier-tool', 'new', 'new-tool']);
  });

  it('reconciles only the matching user message when history arrives mid-turn', () => {
    const sent = user('new');
    const persisted = { ...sent, sourceId: sent.id };
    expect(mergeLiveMessages([persisted, activity('saved-tool')], [sent, activity('live-1'), activity('live-2')])
      .map(message => message.id)).toEqual(['new', 'saved-tool', 'live-2']);
    expect(mergeLiveMessages([persisted], [])).toEqual([persisted]);
  });

  it('uses identity even if the persisted prompt is enriched with additional context', () => {
    const sent = user('new');
    const persisted = user('new', 'Context\n' + paste);
    expect(mergeLiveMessages([persisted], [sent])).toEqual([persisted]);
  });

  it('keeps events that arrived before the prompt without duplicating saved events', () => {
    const earlier = user('earlier');
    const savedEvent = activity('saved-event');
    const liveEvent = activity('live-event');
    const sent = user('new');
    expect(mergeLiveMessages([earlier, savedEvent, sent], [savedEvent, liveEvent, sent]))
      .toEqual([earlier, savedEvent, liveEvent, sent]);
  });
});

describe('joinLiveItems', () => {
  const live = (id: string) => ({ id, role: 'activity' as const, content: id, kind: 'text' as const, timestamp: '' });
  it('puts what the turn showed earlier first and keeps each item once', () => {
    expect(joinLiveItems([live('a'), live('b')], [live('b'), live('c')]).map(message => message.id)).toEqual(['a', 'b', 'c']);
    expect(joinLiveItems([], [live('c')]).map(message => message.id)).toEqual(['c']);
    // Given twice (two states in a row carry the same items): nothing is doubled.
    expect(joinLiveItems([live('a')], joinLiveItems([live('a')], [])).map(message => message.id)).toEqual(['a']);
  });
});
