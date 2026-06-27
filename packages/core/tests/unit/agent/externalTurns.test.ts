import { describe, it, expect } from 'vitest';
import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import { ExternalTurnWriter, findExternalInsertIndex, type ExternalTurnTarget } from '../../../src/agent/lifecycle/externalTurns.js';

function target(messages: BaseMessage[] = [], sessionName = 'chat-1') {
  let saves = 0;
  const t: ExternalTurnTarget & { saves: () => number; sessionName: string } = {
    sessionName,
    context: { state: { messages } },
    saveHistory: () => { saves += 1; },
    saves: () => saves,
  };
  return t;
}

const toolCall = (id: string) => new AIMessage({ content: '', tool_calls: [{ id, name: 'read_file', args: {} }] });

describe('findExternalInsertIndex', () => {
  it('appends at the end of a settled conversation', () => {
    const msgs = [new HumanMessage('hi'), toolCall('a'), new ToolMessage({ content: 'r', tool_call_id: 'a' }), new AIMessage('done')];
    expect(findExternalInsertIndex(msgs)).toBe(4);
  });

  it('inserts before an unanswered tool call instead of between call and result', () => {
    const msgs = [new HumanMessage('hi'), toolCall('a')];
    expect(findExternalInsertIndex(msgs)).toBe(1);
    const partial = [new HumanMessage('hi'), new AIMessage({ content: '', tool_calls: [{ id: 'a', name: 'x', args: {} }, { id: 'b', name: 'y', args: {} }] }), new ToolMessage({ content: 'r', tool_call_id: 'a' })];
    expect(findExternalInsertIndex(partial)).toBe(1);
  });
});

describe('ExternalTurnWriter', () => {
  it('appends immediately with an id, metadata and persistence when idle', () => {
    const t = target();
    const written: number[] = [];
    const writer = new ExternalTurnWriter({ onWritten: (_t, msgs) => written.push(msgs.length), createId: () => 'id-1' });
    const result = writer.append(t, { role: 'assistant', text: '  hello  ', source: 'voice', metadata: { voiceModel: 'gpt-realtime', timestamp: 'spoofed' } });
    expect(result).toEqual({ status: 'appended', id: 'id-1' });
    const [msg] = t.context.state.messages;
    expect(msg!.id).toBe('id-1');
    expect(msg!.content).toBe('hello');
    expect(msg!.additional_kwargs.via).toBe('voice');
    expect(msg!.additional_kwargs.voiceModel).toBe('gpt-realtime');
    expect(msg!.additional_kwargs.timestamp).not.toBe('spoofed');
    expect(t.saves()).toBe(1);
    expect(written).toEqual([1]);
  });

  it('rejects empty text and caps long text', () => {
    const t = target();
    const writer = new ExternalTurnWriter({ maxChars: 5 });
    expect(writer.append(t, { role: 'user', text: '   ', source: 'voice' })).toEqual({ status: 'rejected', reason: 'empty' });
    writer.append(t, { role: 'user', text: 'abcdefgh', source: 'voice' });
    expect(t.context.state.messages[0]!.content).toBe('abcde…');
  });

  it('queues writes during a turn and flushes them after the turn replaced history', async () => {
    const t = target([new HumanMessage('before')]);
    const writer = new ExternalTurnWriter();
    await writer.track(async () => {
      expect(writer.append(t, { role: 'user', text: 'spoken 1', source: 'voice' }).status).toBe('queued');
      expect(writer.append(t, { role: 'assistant', text: 'spoken 2', source: 'voice' }).status).toBe('queued');
      // The turn overwrites the message list when it completes (as invoke() does).
      t.context.state.messages = [new HumanMessage('before'), new HumanMessage('typed'), new AIMessage('answer')];
      expect(writer.pending).toBe(2);
    });
    expect(writer.pending).toBe(0);
    expect(t.context.state.messages.map((m) => m.content)).toEqual(['before', 'typed', 'answer', 'spoken 1', 'spoken 2']);
    expect(t.saves()).toBe(1);
  });

  it('flushes even when the turn fails, and drops entries after a chat switch', async () => {
    const t = target();
    const writer = new ExternalTurnWriter();
    await expect(writer.track(async () => {
      writer.append(t, { role: 'user', text: 'kept', source: 'voice' });
      throw new Error('boom');
    })).rejects.toThrow('boom');
    expect(t.context.state.messages).toHaveLength(1);

    await writer.track(async () => {
      writer.append(t, { role: 'user', text: 'stale', source: 'voice' });
      t.sessionName = 'chat-2';
    });
    expect(t.context.state.messages).toHaveLength(1);
  });

  it('bounds the queue', async () => {
    const t = target();
    const writer = new ExternalTurnWriter({ maxQueued: 1 });
    await writer.track(async () => {
      writer.append(t, { role: 'user', text: 'a', source: 'voice' });
      expect(writer.append(t, { role: 'user', text: 'b', source: 'voice' })).toEqual({ status: 'rejected', reason: 'queue-full' });
    });
  });
});
