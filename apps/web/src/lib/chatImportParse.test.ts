import { describe, expect, it } from 'vitest';
import { extractConversations } from './chatImportParse.js';

const node = (parent: string | null, children: string[], role: string, text: string, time = 0) => ({
  parent, children, message: { author: { role }, content: { parts: [text] }, create_time: time },
});

describe('chat import parsing', () => {
  it('follows only the active branch of a ChatGPT mapping', () => {
    const mapping = {
      root: { parent: null, children: ['u1'], message: null },
      u1: node('root', ['a1'], 'user', 'hello'),
      a1: node('u1', ['u2old', 'u2new'], 'assistant', 'hi'),
      u2old: node('a1', ['a2old'], 'user', 'old question'),
      a2old: node('u2old', [], 'assistant', 'old answer'),
      u2new: node('a1', ['a2new'], 'user', 'new question'),
      a2new: node('u2new', [], 'assistant', 'new answer'),
    };
    const [chat] = extractConversations([{ title: 'T', mapping, current_node: 'a2new' }]);
    expect(chat.messages.map((m) => m.content)).toEqual(['hello', 'hi', 'new question', 'new answer']);
  });
  it('handles a linear mapping and skips system/empty nodes', () => {
    const mapping = {
      s: node(null, ['u'], 'system', 'sys'),
      u: node('s', ['a'], 'user', 'q'),
      a: node('u', [], 'assistant', '   '),
    };
    const [chat] = extractConversations([{ mapping, current_node: 'a' }]);
    expect(chat.messages).toEqual([{ role: 'user', content: 'q' }]);
    expect(chat.title).toBe('Imported chat');
  });
  it('falls back to the latest childless node without current_node', () => {
    const mapping = {
      u1: node(null, ['a1', 'a1b'], 'user', 'q'),
      a1: node('u1', [], 'assistant', 'first', 1),
      a1b: node('u1', [], 'assistant', 'latest', 2),
    };
    const [chat] = extractConversations([{ mapping }]);
    expect(chat.messages.map((m) => m.content)).toEqual(['q', 'latest']);
  });
  it('reads the Claude format', () => {
    const out = extractConversations([{ name: 'C', chat_messages: [{ sender: 'human', text: ' hi ' }, { sender: 'assistant', text: 'yo' }, { sender: 'tool', text: 'x' }] }]);
    expect(out).toEqual([{ title: 'C', messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }] }]);
  });
  it('ignores non-arrays and empty chats', () => {
    expect(extractConversations({})).toEqual([]);
    expect(extractConversations([{ chat_messages: [] }])).toEqual([]);
  });
});
