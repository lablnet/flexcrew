import { describe, it, expect } from 'vitest';
import { AIMessage, HumanMessage } from '@flexcrew/core';
import type { AgentInstance } from '@flexcrew/core/types/agent_instance.js';
import { emptyBranchStore, startEdit, switchVersion } from '@flexcrew/core/services/session/conversationBranches.js';
import { messagesFromAgent } from './messages.js';

type AgentMessages = AgentInstance['context']['state']['messages'];

const human = (id: string, content: string) => new HumanMessage({ id, content });
const ai = (id: string, content: string) => new AIMessage({ id, content });
const agentWith = (messages: AgentMessages) =>
  ({ context: { state: { messages } }, config: { sessionName: 'chat-test' } }) as unknown as AgentInstance;

describe('messagesFromAgent: editing support', () => {
  it('exposes the id of each user message so it can be edited, but not assistant messages', () => {
    const shown = messagesFromAgent(agentWith([human('h1', 'hi'), ai('a1', 'hello')]), '/tmp');
    expect(shown[0]?.id).toBe('h1');
    expect(shown.map(m => [m.role, m.sourceId])).toEqual([['user', 'h1'], ['assistant', undefined]]);
  });

  it('does not offer editing for slash commands or messages without an id', () => {
    const shown = messagesFromAgent(agentWith([human('h1', '/compact'), new HumanMessage({ content: 'no id' })]), '/tmp');
    expect(shown[0]?.id).toBe('h1');
    expect(shown.map(m => m.sourceId)).toEqual([undefined, undefined]);
  });

  it('adds no version info when the chat was never edited', () => {
    const shown = messagesFromAgent(agentWith([human('h1', 'hi'), ai('a1', 'hello')]), '/tmp', emptyBranchStore());
    expect(shown.every(m => m.branch === undefined)).toBe(true);
  });

  it('reports the position and count of an edited message, and follows a version switch', () => {
    const original = [human('h1', 'one'), ai('a1', 'r1'), human('h2', 'two'), ai('a2', 'r2')];
    const edit = startEdit(original, emptyBranchStore(), 'h2', 'h2b');
    const live = [...edit.messages, human('h2b', 'two edited'), ai('a2b', 'r2b')];

    const onEdited = messagesFromAgent(agentWith(live), '/tmp', edit.store);
    const edited = onEdited.find(m => m.sourceId === 'h2b')!;
    expect(edited.branch).toEqual({ forkId: edit.forkId, position: 2, count: 2 });
    // The first message has no alternatives, so no switcher.
    expect(onEdited.find(m => m.sourceId === 'h1')!.branch).toBeUndefined();

    const back = switchVersion(live, edit.store, edit.forkId, 0);
    const onOriginal = messagesFromAgent(agentWith(back.messages), '/tmp', back.store);
    expect(onOriginal.find(m => m.sourceId === 'h2')!.branch).toEqual({ forkId: edit.forkId, position: 1, count: 2 });
    expect(onOriginal.some(m => m.content === 'two edited')).toBe(false);
  });
});

describe('messagesFromAgent: finished background work', () => {
  it('shows a wake message as a one-line notice that cannot be edited', () => {
    const wake = '[Background work finished]\nFlexCrew sent this message, not the user.\n\nSpecialist "Backend review" (sub-1) finished. Its report:\n\nA very long report';
    const shown = messagesFromAgent(agentWith([human('h1', 'review it'), ai('a1', 'started'), human('h2', wake), ai('a2', 'done')]), '/tmp');
    expect(shown.map(m => [m.role, m.content, m.sourceId])).toEqual([
      ['user', 'review it', 'h1'],
      ['assistant', 'started', undefined],
      ['system', 'Background work finished: Backend review', undefined],
      ['assistant', 'done', undefined],
    ]);
  });
});

describe('messagesFromAgent: messages with images', () => {
  const withImage = (id: string, text: string) => new HumanMessage({
    id,
    content: [
      { type: 'text', text },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } },
    ],
    additional_kwargs: { attachments: [{ id: 'att-1', name: 'shot.png', kind: 'image' }] },
  });

  it('shows the text the user wrote, not "[object Object]", and keeps the message editable', () => {
    const shown = messagesFromAgent(agentWith([withImage('h1', 'what is this'), ai('a1', 'A settings screen.')]), '/tmp');
    expect(shown[0]).toMatchObject({ role: 'user', content: 'what is this', sourceId: 'h1' });
    expect(shown[0]!.attachments).toHaveLength(1);
    expect(shown.some(m => m.content.includes('[object Object]'))).toBe(false);
  });

  it('shows an edited version of such a message by its new text', () => {
    const original = [withImage('h1', 'what is this'), ai('a1', 'r1')];
    const edit = startEdit(original, emptyBranchStore(), 'h1', 'h1b');
    const shown = messagesFromAgent(agentWith([...edit.messages, withImage('h1b', 'sure?'), ai('a1b', 'r2')]), '/tmp', edit.store);
    expect(shown.find(m => m.sourceId === 'h1b')!.content).toBe('sure?');
  });

  it('shows the text of a system message made of parts', () => {
    const system = { id: 's1', content: [{ type: 'text', text: 'Note' }], additional_kwargs: {}, getType: () => 'system' };
    const shown = messagesFromAgent({ context: { state: { messages: [system] } }, config: {} } as never, '/tmp');
    expect(shown[0]!.content).toBe('Note');
  });
});

describe('messagesFromAgent: multimodal commands', () => {
  it('does not offer editing for a slash command sent as content blocks', () => {
    const cmd = { id: 'h1', content: [{ type: 'text', text: '/compact' }], additional_kwargs: {}, getType: () => 'human' };
    const shown = messagesFromAgent({ context: { state: { messages: [cmd] } }, config: {} } as never, '/tmp');
    expect(shown[0]!.sourceId).toBeUndefined();
  });
});
