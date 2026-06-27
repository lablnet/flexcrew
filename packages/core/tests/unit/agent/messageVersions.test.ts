import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import type { AgentRuntime } from '../../../src/types/agent_runtime.js';
import { FileCheckpointSaver } from '../../../src/services/session/fileCheckpointer.js';
import { SessionStore } from '../../../src/services/session/sessionStore.js';
import { saveHistory, persistUserTurn } from '../../../src/agent/lifecycle/history.js';
import { graphConfig } from '../../../src/agent/graph/config.js';
import { beginMessageEdit, switchMessageVersion, loadBranchStore } from '../../../src/agent/lifecycle/messageVersions.js';
import { BranchError, branchInfo } from '../../../src/services/session/conversationBranches.js';

/** A real LangGraph agent with a scripted model that records exactly what the model is shown each turn. */
function makeAgent(projectRoot: string, options: { persistHistory?: boolean } = {}) {
  const seen: string[][] = [];
  const checkpointer = new FileCheckpointSaver(projectRoot, false);
  const graph = createReactAgent({
    llm: new FakeListChatModel({ responses: Array.from({ length: 40 }, (_, i) => `reply-${i + 1}`) }) as never,
    tools: [],
    checkpointer,
    prompt: (state: { messages: BaseMessage[] }) => { seen.push(state.messages.map(m => String(m.content))); return state.messages; },
  });
  const sessionStore = new SessionStore(projectRoot);
  const agent = {
    config: { persistHistory: options.persistHistory ?? true },
    graph, checkpointer, sessionStore, sessionName: 'chat-test',
    context: { state: { messages: [] as BaseMessage[] } },
  } as unknown as AgentRuntime;

  /** The essentials of invokeAgent: add the user message, run the graph on the whole history, save. */
  async function send(text: string, messageId?: string) {
    persistUserTurn(agent, text, undefined, messageId);
    const result = await agent.graph.invoke({ messages: [...agent.context.state.messages] }, graphConfig(agent));
    agent.context.state.messages = result.messages as BaseMessage[];
    saveHistory(agent);
  }
  const transcript = () => agent.context.state.messages.map(m => String(m.content));
  const graphMessages = async () => ((await agent.graph.getState(graphConfig(agent))).values.messages ?? []).map((m: BaseMessage) => String(m.content));
  return { agent, send, seen, sessionStore, transcript, graphMessages };
}

const idOf = (agent: AgentRuntime, text: string) => agent.context.state.messages.find(m => m.getType() === 'human' && m.content === text)!.id!;
const codeOf = async (fn: () => Promise<unknown>) => { try { await fn(); return null; } catch (e) { return e instanceof BranchError ? e.code : `other:${(e as Error).message}`; } };

describe('editing messages and switching versions (real graph, scripted model)', () => {
  let dir: string;
  const prevHome = process.env.FLEXCREW_HOME;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-versions-')); process.env.FLEXCREW_HOME = dir; fs.mkdirSync(path.join(dir, 'project')); });
  afterEach(() => { if (prevHome === undefined) delete process.env.FLEXCREW_HOME; else process.env.FLEXCREW_HOME = prevHome; fs.rmSync(dir, { recursive: true, force: true }); });
  const project = () => path.join(dir, 'project');

  it('an edited message is answered without the old continuation in the model context', async () => {
    const { agent, send, seen, transcript, graphMessages } = makeAgent(project());
    await send('first'); await send('second'); await send('third');
    expect(transcript()).toEqual(['first', 'reply-1', 'second', 'reply-2', 'third', 'reply-3']);

    const edit = await beginMessageEdit(agent, idOf(agent, 'second'));
    // The conversation is cut back everywhere: what is saved/shown and what the model will see.
    expect(transcript()).toEqual(['first', 'reply-1']);
    expect(await graphMessages()).toEqual(['first', 'reply-1']);

    await send('second, reworded', edit.newMessageId);
    const shown = seen.at(-1)!;
    expect(shown).toEqual(['first', 'reply-1', 'second, reworded']);
    expect(shown.join(' ')).not.toMatch(/second(?!,)|third|reply-2|reply-3/);
    expect(transcript().slice(0, 3)).toEqual(['first', 'reply-1', 'second, reworded']);
  });

  it('records both versions so the UI can show 2/2, and persists them', async () => {
    const { agent, send, sessionStore } = makeAgent(project());
    await send('first'); await send('second');
    const edit = await beginMessageEdit(agent, idOf(agent, 'second'));
    await send('second, reworded', edit.newMessageId);

    const info = branchInfo(agent.context.state.messages, await loadBranchStore(agent));
    expect(info.get(edit.newMessageId)).toMatchObject({ position: 2, count: 2 });
    // Saved to storage too (what survives a restart).
    expect(sessionStore.getBranches('chat-test').forks).toHaveLength(1);
    expect(sessionStore.load('chat-test')!.map(m => String(m.content))).toEqual(['first', 'reply-1', 'second, reworded', 'reply-3']);
  });

  it('switching back restores the original conversation for the model too, and forward again restores the edit', async () => {
    const { agent, send, seen, transcript, graphMessages } = makeAgent(project());
    await send('first'); await send('second');
    const originalSecondId = idOf(agent, 'second');
    const edit = await beginMessageEdit(agent, originalSecondId);
    await send('second, reworded', edit.newMessageId);
    const forkId = (await loadBranchStore(agent)).forks[0]!.id;

    await switchMessageVersion(agent, forkId, 0);
    expect(transcript()).toEqual(['first', 'reply-1', 'second', 'reply-2']);
    expect(await graphMessages()).toEqual(['first', 'reply-1', 'second', 'reply-2']);

    // A new message on the original version is answered with only that version's history.
    await send('fourth');
    expect(seen.at(-1)).toEqual(['first', 'reply-1', 'second', 'reply-2', 'fourth']);

    await switchMessageVersion(agent, forkId, 1);
    expect(transcript()).toEqual(['first', 'reply-1', 'second, reworded', 'reply-3']);
    await send('fifth');
    expect(seen.at(-1)).toEqual(['first', 'reply-1', 'second, reworded', 'reply-3', 'fifth']);
  });

  it('three versions, each keeping its own history', async () => {
    const { agent, send, transcript } = makeAgent(project());
    await send('q'); await send('a1');
    const first = await beginMessageEdit(agent, idOf(agent, 'a1'));
    await send('a2', first.newMessageId); await send('a2 follow-up');
    const second = await beginMessageEdit(agent, first.newMessageId);
    await send('a3', second.newMessageId);

    const store = await loadBranchStore(agent);
    expect(store.forks).toHaveLength(1);
    expect(store.forks[0]!.versions).toHaveLength(3);
    const forkId = store.forks[0]!.id;

    await switchMessageVersion(agent, forkId, 1);
    expect(transcript().filter(t => /^a\d/.test(t))).toEqual(['a2', 'a2 follow-up']);
    await switchMessageVersion(agent, forkId, 0);
    expect(transcript().filter(t => /^a\d/.test(t))).toEqual(['a1']);
    await switchMessageVersion(agent, forkId, 2);
    expect(transcript().filter(t => /^a\d/.test(t))).toEqual(['a3']);
  });

  it('can edit the very first message', async () => {
    const { agent, send, seen, transcript } = makeAgent(project());
    await send('hello'); await send('more');
    const edit = await beginMessageEdit(agent, idOf(agent, 'hello'));
    expect(transcript()).toEqual([]);
    await send('hello there', edit.newMessageId);
    expect(seen.at(-1)).toEqual(['hello there']);
    expect(branchInfo(agent.context.state.messages, await loadBranchStore(agent)).get(edit.newMessageId)).toMatchObject({ position: 2, count: 2 });
  });

  it('hands back the original attachments so the edit can re-send them', async () => {
    const { agent, send } = makeAgent(project());
    await send('look at this');
    const attachment = { id: 'a', name: 'pic.png', kind: 'image', storedPath: '/x' } as never;
    agent.context.state.messages[0]!.additional_kwargs.attachments = [attachment];
    const edit = await beginMessageEdit(agent, idOf(agent, 'look at this'));
    expect(edit.attachments).toEqual([attachment]);
  });

  it('works on an older chat whose messages were saved without ids', async () => {
    const { agent, send } = makeAgent(project());
    await send('old question'); await send('another');
    for (const m of agent.context.state.messages) delete (m as { id?: string }).id;
    const target = agent.context.state.messages.find(m => m.content === 'another')!;
    // The id the UI would hold was stamped when the history was loaded; emulate with ensureMessageIds.
    (await import('../../../src/services/session/conversationBranches.js')).ensureMessageIds(agent.context.state.messages);
    const edit = await beginMessageEdit(agent, target.id!);
    expect(agent.context.state.messages.map(m => String(m.content))).toEqual(['old question', 'reply-1']);
    expect(edit.store.forks).toHaveLength(1);
  });

  it('refuses cleanly: unknown message, assistant message, slash command, history off', async () => {
    const { agent, send } = makeAgent(project());
    await send('hello'); await send('/compact');
    expect(await codeOf(() => beginMessageEdit(agent, 'nope'))).toBe('message-not-found');
    expect(await codeOf(() => beginMessageEdit(agent, agent.context.state.messages.find(m => m.getType() === 'ai')!.id!))).toBe('not-a-user-message');
    expect(await codeOf(() => beginMessageEdit(agent, idOf(agent, '/compact')))).toBe('command-message');
    const off = makeAgent(project(), { persistHistory: false });
    expect(await codeOf(() => beginMessageEdit(off.agent, 'x'))).toBe('history-disabled');
    expect(await codeOf(() => switchMessageVersion(off.agent, 'f', 0))).toBe('history-disabled');
    // Nothing was changed by any refused request.
    expect(agent.context.state.messages).toHaveLength(4);
  });

  it('refuses an edit when over budget, before anything is changed (no empty version left behind)', async () => {
    const { agent, send, sessionStore, transcript } = makeAgent(project());
    await send('first'); await send('second');
    Object.assign(agent, { budget: { isOverBudget: () => true, summary: () => 'spent' } });
    (agent.config as { maxBudgetUsd?: number }).maxBudgetUsd = 1;
    await expect(beginMessageEdit(agent, idOf(agent, 'second'))).rejects.toThrow('Budget limit reached');
    expect(transcript()).toEqual(['first', 'reply-1', 'second', 'reply-2']);
    expect(sessionStore.getBranches('chat-test').forks).toEqual([]);
  });

  it('rolls everything back if saving fails: transcript, saved copy and the model context are untouched', async () => {
    const { agent, send, sessionStore, transcript, graphMessages } = makeAgent(project());
    await send('first'); await send('second');
    const savedBefore = sessionStore.load('chat-test')!.map(m => String(m.content));
    const original = sessionStore.saveBranched.bind(sessionStore);
    sessionStore.saveBranched = () => { throw new Error('disk full'); };

    await expect(beginMessageEdit(agent, idOf(agent, 'second'))).rejects.toThrow('disk full');
    expect(transcript()).toEqual(['first', 'reply-1', 'second', 'reply-2']);
    expect(await graphMessages()).toEqual(['first', 'reply-1', 'second', 'reply-2']);
    expect(sessionStore.load('chat-test')!.map(m => String(m.content))).toEqual(savedBefore);
    expect(sessionStore.getBranches('chat-test').forks).toEqual([]);
    sessionStore.saveBranched = original;
  });

  it('refuses to switch to a version that does not exist and leaves the chat as it was', async () => {
    const { agent, send, transcript } = makeAgent(project());
    await send('first'); await send('second');
    const edit = await beginMessageEdit(agent, idOf(agent, 'second'));
    await send('second b', edit.newMessageId);
    const forkId = (await loadBranchStore(agent)).forks[0]!.id;
    const before = transcript();
    expect(await codeOf(() => switchMessageVersion(agent, forkId, 9))).toBe('version-not-found');
    expect(await codeOf(() => switchMessageVersion(agent, 'unknown', 0))).toBe('fork-not-found');
    expect(transcript()).toEqual(before);
  });

  it('switching to the already active version changes nothing', async () => {
    const { agent, send, transcript } = makeAgent(project());
    await send('first'); await send('second');
    const edit = await beginMessageEdit(agent, idOf(agent, 'second'));
    await send('second b', edit.newMessageId);
    const forkId = (await loadBranchStore(agent)).forks[0]!.id;
    const before = transcript();
    await switchMessageVersion(agent, forkId, 1);
    expect(transcript()).toEqual(before);
  });

  it('a started-but-unsent edit can be abandoned by switching back', async () => {
    const { agent, send, transcript } = makeAgent(project());
    await send('first'); await send('second');
    await beginMessageEdit(agent, idOf(agent, 'second'));
    const forkId = (await loadBranchStore(agent)).forks[0]!.id;
    await switchMessageVersion(agent, forkId, 0);
    expect(transcript()).toEqual(['first', 'reply-1', 'second', 'reply-2']);
  });

  it('keeps the model context free of duplicate or stale messages across many edits and switches', async () => {
    const { agent, send, seen } = makeAgent(project());
    await send('one'); await send('two'); await send('three');
    for (let i = 0; i < 3; i++) {
      const target = agent.context.state.messages.filter(m => m.getType() === 'human').at(-1)!;
      const edit = await beginMessageEdit(agent, target.id!);
      await send(`edited-${i}`, edit.newMessageId);
      const forkId = (await loadBranchStore(agent)).forks.find(f => f.versions.some(v => v.userMessageId === edit.newMessageId))!.id;
      const versionCount = (await loadBranchStore(agent)).forks.find(f => f.id === forkId)!.versions.length;
      await switchMessageVersion(agent, forkId, 0);
      await switchMessageVersion(agent, forkId, versionCount - 1);
    }
    for (const context of seen) {
      const humanTurns = context.filter(t => /^(one|two|three|edited-\d)$/.test(t));
      expect(new Set(humanTurns).size).toBe(humanTurns.length);
    }
    expect(agent.context.state.messages.every(m => !!m.id)).toBe(true);
  });
});

describe('user message ids', () => {
  it('persistUserTurn gives every user message an id and honours a supplied one', () => {
    const agent = { config: { persistHistory: false }, context: { state: { messages: [] as BaseMessage[] } }, sessionName: 's' } as unknown as AgentRuntime;
    persistUserTurn(agent, 'a');
    persistUserTurn(agent, 'b', undefined, 'fixed-id');
    const [first, second] = agent.context.state.messages as [HumanMessage, HumanMessage];
    expect(first.id).toBeTruthy();
    expect(second.id).toBe('fixed-id');
    expect(agent.context.state.messages.every(m => m instanceof HumanMessage || m instanceof AIMessage)).toBe(true);
  });
});
