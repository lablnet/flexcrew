/**
 * Steering through the same graph constructor the app uses: a message added while the agent works
 * reaches the model at its next step, becomes a user message of the conversation, and one the
 * turn never got to stays with the host.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { RunnableLambda } from '@langchain/core/runnables';
import { DynamicStructuredTool } from '@langchain/core/tools';
import '../../../src/tools/registry.js';
import { createAgentGraph } from '../../../src/agent/graph/builder.js';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addSteering, hasSteering, steeredFilesNote, STEERING_LIMITS, STEERING_NOTE, takeSteering, withdrawSteering } from '../../../src/services/agent/steering.js';
import type { MessageAttachment } from '../../../src/types/attachment.js';

const file = (name: string, kind: MessageAttachment['kind'], storedPath = `/store/${name}`, mimeType?: string): MessageAttachment => ({ id: name, name, kind, storedPath, mimeType });

describe('steering rules', () => {
  it('keeps messages in order and hands them over once', () => {
    const agent = {};
    expect(addSteering(agent, { id: 'a', text: ' first ' })).toBe(true);
    expect(addSteering(agent, { id: 'b', text: 'second' })).toBe(true);
    expect(hasSteering(agent)).toBe(true);
    expect(takeSteering(agent)).toEqual([{ id: 'a', text: 'first' }, { id: 'b', text: 'second' }]);
    expect(takeSteering(agent)).toEqual([]);
    expect(hasSteering(agent)).toBe(false);
  });

  it('refuses empty, over-long, duplicate and too many messages', () => {
    const agent = {};
    expect(addSteering(agent, { id: 'a', text: '   ' })).toBe(false);
    expect(addSteering(agent, { id: '', text: 'x' })).toBe(false);
    expect(addSteering(agent, { id: 'a', text: 'x'.repeat(STEERING_LIMITS.textChars + 1) })).toBe(false);
    expect(addSteering(agent, { id: 'a', text: 'x' })).toBe(true);
    expect(addSteering(agent, { id: 'a', text: 'again' })).toBe(false);
    for (let index = 1; index < STEERING_LIMITS.waiting; index++) expect(addSteering(agent, { id: `m${index}`, text: 'x' })).toBe(true);
    expect(addSteering(agent, { id: 'one-too-many', text: 'x' })).toBe(false);
  });

  it('takes files with or without text, and bounds them', () => {
    const agent = {};
    expect(addSteering(agent, { id: 'f', text: '', attachments: [file('a.txt', 'file')] })).toBe(true);
    expect(addSteering(agent, { id: 'too-many', text: 'x', attachments: Array.from({ length: STEERING_LIMITS.attachments + 1 }, (_, index) => file(`${index}.txt`, 'file')) })).toBe(false);
    expect(addSteering(agent, { id: 'none', text: ' ', attachments: [] })).toBe(false);
    expect(takeSteering(agent)).toEqual([{ id: 'f', text: '', attachments: [file('a.txt', 'file')] }]);
  });

  it('names non-image files for the model and leaves pictures out of the note', () => {
    const isImage = (attachment: MessageAttachment) => attachment.kind === 'image';
    expect(steeredFilesNote(undefined, isImage)).toBe('');
    expect(steeredFilesNote([file('shot.png', 'image')], isImage)).toBe('');
    expect(steeredFilesNote([file('shot.png', 'image'), file('log.txt', 'file'), file('src', 'directory', '/repo/src')], isImage))
      .toBe('Files attached to this message (read them with your tools):\n- log.txt → /store/log.txt\n- [folder] src → /repo/src');
  });

  it('tells the model to acknowledge the message and answer it before finishing', () => {
    expect(STEERING_NOTE).toMatch(/acknowledge/i);
    expect(STEERING_NOTE).toMatch(/final reply/i);
    expect(STEERING_NOTE).toMatch(/Do not start over/);
  });

  it('lets a waiting message be withdrawn, and keeps agents apart', () => {
    const agent = {};
    const other = {};
    addSteering(agent, { id: 'a', text: 'x' });
    expect(withdrawSteering(other, 'a')).toBe(false);
    expect(withdrawSteering(agent, 'a')).toBe(true);
    expect(withdrawSteering(agent, 'a')).toBe(false);
    expect(takeSteering(agent)).toEqual([]);
  });
});

function agentWith(script: Array<(messages: BaseMessage[]) => AIMessage>, onTool: () => void = () => undefined) {
  const requests: BaseMessage[][] = [];
  const steered: Array<Array<{ id: string; text: string }>> = [];
  const work = new DynamicStructuredTool({ name: 'mcp__x__work', description: 'does work', schema: z.object({}), func: async () => { onTool(); return 'worked'; } });
  const agent = {
    llm: { bindTools: () => RunnableLambda.from((messages: BaseMessage[]) => { requests.push(messages); return script.shift()!(messages); }) },
    config: { model: 'openai:test', sessionName: 'code-1' },
    role: 'coding', agentMode: 'build', sessionName: 'code-1',
    mcpTools: [work], extraTools: [],
    workspace: { root: '/tmp/none', resolve: (value: string) => value },
    hookManager: { triggerPreTool: () => undefined, triggerPostTool: () => undefined },
    editSnapshots: { capture: () => undefined },
    context: { setToolsTokenOverhead: () => undefined, state: { messages: [] } },
    onSteered: (messages: Array<{ id: string; text: string }>) => { steered.push(messages); },
  } as any;
  return { agent, requests, steered };
}

const useTool = () => new AIMessage({ content: '', tool_calls: [{ id: 'call-1', name: 'mcp__x__work', args: {} }] });
const texts = (messages: BaseMessage[]) => messages.filter((message) => message.getType() === 'human').map((message) => String(message.content));

describe('steering in the agent graph', () => {
  it('hands a message sent during a tool call to the model at its next step, as a user message', async () => {
    let agentRef: object;
    const { agent, requests, steered } = agentWith(
      [useTool, () => new AIMessage('done, with the change')],
      // The user writes while the tool runs.
      () => { addSteering(agentRef, { id: 'steer-1', text: 'use tabs, not spaces' }); },
    );
    agentRef = agent;
    const result = await createAgentGraph(agent, 'SYSTEM').invoke({ messages: [new HumanMessage({ id: 'h1', content: 'format the file' })] });

    // The first request has only the original message; the second carries the steered one with its note.
    expect(texts(requests[0])).toEqual(['format the file']);
    expect(texts(requests[1])).toEqual(['format the file', `use tabs, not spaces\n\n[${STEERING_NOTE}]`]);
    expect(steered).toEqual([[{ id: 'steer-1', text: 'use tabs, not spaces' }]]);

    // The conversation keeps the user's own words, after the tool result and before the answer.
    const kept = result.messages.map((message: BaseMessage) => [message.getType(), String(message.content)]);
    expect(kept).toEqual([['human', 'format the file'], ['ai', ''], ['tool', 'worked'], ['human', 'use tabs, not spaces'], ['ai', 'done, with the change']]);
    const stored = result.messages[3];
    expect(stored.id).toBe('steer-1');
    expect(stored.additional_kwargs.steered).toBe(true);
    expect(hasSteering(agent)).toBe(false);
  });

  it('leaves a message with the host when the turn ends before another step', async () => {
    const { agent, requests } = agentWith([(messages) => { addSteering(agent, { id: 'late', text: 'one more thing' }); return new AIMessage(`answered ${messages.length}`); }]);
    const result = await createAgentGraph(agent, 'SYSTEM').invoke({ messages: [new HumanMessage('hello')] });
    expect(requests).toHaveLength(1);
    expect(result.messages.map((message: BaseMessage) => message.getType())).toEqual(['human', 'ai']);
    // Not delivered: it is still waiting, for the host to send the normal way.
    expect(takeSteering(agent)).toEqual([{ id: 'late', text: 'one more thing' }]);
  });

  it('does not repeat the note for a steered message of an earlier turn', async () => {
    const { agent, requests } = agentWith([() => new AIMessage('ok')]);
    const earlier = new HumanMessage({ id: 's0', content: 'earlier steer', additional_kwargs: { steered: true } });
    await createAgentGraph(agent, 'SYSTEM').invoke({ messages: [new HumanMessage('first'), new AIMessage('a'), earlier, new AIMessage('b'), new HumanMessage('second')] });
    expect(texts(requests[0])).toEqual(['first', 'earlier steer', 'second']);
  });

  it('hands a steered picture to the model as an image block, with the note after it', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'steer-image-'));
    const stored = join(folder, 'shot.png');
    writeFileSync(stored, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    let agentRef: object;
    const { agent, requests } = agentWith(
      [useTool, () => new AIMessage('looked at it')],
      () => { addSteering(agentRef, { id: 'pic', text: 'see this', attachments: [file('shot.png', 'image', stored, 'image/png'), file('notes.md', 'file', '/store/notes.md')] }); },
    );
    agentRef = agent;
    const result = await createAgentGraph(agent, 'SYSTEM').invoke({ messages: [new HumanMessage({ id: 'h1', content: 'fix the page' })] });

    const sent = requests[1].filter((message) => message.getType() === 'human')[1];
    const blocks = sent.content as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    expect(blocks[0]).toEqual({ type: 'text', text: 'see this' });
    expect(blocks[1].type).toBe('image_url');
    expect(blocks[1].image_url?.url.startsWith('data:image/png;base64,')).toBe(true);
    expect(blocks[2]).toEqual({ type: 'text', text: `Files attached to this message (read them with your tools):\n- notes.md → /store/notes.md\n\n[${STEERING_NOTE}]` });

    // The stored message keeps the user's words, the picture and the files for the transcript, and no note.
    const kept = result.messages.find((message: BaseMessage) => message.id === 'pic');
    expect(kept.additional_kwargs.attachments).toHaveLength(2);
    expect(JSON.stringify(kept.content)).not.toContain(STEERING_NOTE);
    expect(JSON.stringify(kept.content)).not.toContain('notes.md');
  });
});
