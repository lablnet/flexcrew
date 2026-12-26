import { afterEach, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { emptyCheckpoint } from '@langchain/langgraph';
import { createDesktopModelCallbacks } from '../../../../apps/desktop/src/main/agentStreamCallbacks.js';
import { FileCheckpointSaver } from '../../src/services/session/fileCheckpointer.js';
import { recordModelDiagnostic } from '../../src/services/agent/diagnostics.js';
import { ConfigManager } from '../../src/config/loader.js';
import { getProjectStoreDir } from '../../src/paths/flexcrewPaths.js';
import { persistUserTurn } from '../../src/agent/lifecycle/history.js';
import type { AgentRuntime } from '../../src/types/agent_runtime.js';

let home: string;
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); if (home) fs.rmSync(home, { recursive: true, force: true }); });
function setup() { home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-general-')); vi.stubEnv('FLEXCREW_HOME', home); return ConfigManager.loadFromEnv(home); }

it.each([false, true])('only emits incremental desktop events when streaming=%s, but always publishes the complete answer', streaming => {
  const emit = vi.fn(); const complete = vi.fn();
  const callbacks = createDesktopModelCallbacks(streaming, emit, complete);
  callbacks.handleLLMStart(); callbacks.handleLLMNewToken('hello');
  expect(complete).not.toHaveBeenCalled();
  callbacks.handleLLMEnd({ generations: [[{ message: { content: 'hello world' } }]] });
  expect(complete).toHaveBeenCalledExactlyOnceWith('hello world');
  expect(emit.mock.calls.map(call => call[0])).toEqual(streaming ? ['agent:stream-start','agent:stream-token','agent:stream-end'] : []);
});

it('retains user messages in memory with history off, without saving them', () => {
  const save = vi.fn();
  const runtime = { config: { persistHistory: false }, context: { state: { messages: [] } }, sessionStore: { save }, sessionName: 'private' } as unknown as AgentRuntime;
  persistUserTurn(runtime, 'private user turn');
  expect(runtime.context.state.messages[0].content).toBe('private user turn');
  expect(save).not.toHaveBeenCalled();
});

it('keeps graph checkpoints in memory when history is off and stops disk writes when switched off', async () => {
  setup();
  const saver = new FileCheckpointSaver(home, false);
  const configuration = { configurable: { thread_id: 'private' } };
  await saver.put(configuration, emptyCheckpoint(), { source: 'input', step: 0, parents: {} });
  const filename = path.join(getProjectStoreDir(home), 'langgraph', 'checkpoints.json');
  expect(fs.existsSync(filename)).toBe(false);
  expect(await saver.getTuple(configuration)).toBeDefined();
  saver.setPersistence(true);
  await saver.put(configuration, emptyCheckpoint(), { source: 'input', step: 1, parents: {} });
  expect(fs.existsSync(filename)).toBe(true);
  const saved = fs.readFileSync(filename, 'utf8');
  saver.setPersistence(false);
  await saver.put(configuration, emptyCheckpoint(), { source: 'input', step: 2, parents: {} });
  expect(fs.readFileSync(filename, 'utf8')).toBe(saved);
});

it('keeps a memory-only chat out of a shared store that other chats still save', async () => {
  setup();
  // One store per project, shared by every chat: an incognito or history-off chat must never be written by another chat's save.
  const saver = new FileCheckpointSaver(home, true);
  const filename = path.join(getProjectStoreDir(home), 'langgraph', 'checkpoints.json');
  const put = (thread: string, step: number) => saver.put({ configurable: { thread_id: thread } }, emptyCheckpoint(), { source: 'input', step, parents: {} });
  const saved = () => Object.keys(JSON.parse(fs.readFileSync(filename, 'utf8')).storage);
  saver.keepInMemory('incognito');
  await put('incognito', 0);
  await saver.putWrites({ configurable: { thread_id: 'incognito', checkpoint_ns: '', checkpoint_id: 'x' } }, [['messages', 'secret']], 'task');
  await put('normal', 0);
  expect(saved()).toEqual(['normal']);
  expect(fs.readFileSync(filename, 'utf8')).not.toContain('incognito');
  expect(await saver.getTuple({ configurable: { thread_id: 'incognito' } })).toBeDefined();

  // A chat that turns history off keeps what it had saved; nothing newer is written.
  const before = JSON.parse(fs.readFileSync(filename, 'utf8')).storage.normal;
  saver.keepInMemory('normal');
  await put('normal', 1);
  await put('other', 0);
  expect(JSON.parse(fs.readFileSync(filename, 'utf8')).storage.normal).toEqual(before);

  // Deleting a chat removes it completely, also what it saved before.
  await saver.deleteThread('normal');
  await saver.deleteThread('incognito');
  expect(saved()).toEqual(['other']);
});

it('records diagnostics only when enabled, with metadata rather than conversation content', () => {
  const config = setup(); const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  const filename = path.join(getProjectStoreDir(home), 'runtime-diagnostics.jsonl');
  recordModelDiagnostic({ ...config, verbose: false }, { event: 'model:start', stream: true });
  expect(fs.existsSync(filename)).toBe(false);
  recordModelDiagnostic({ ...config, verbose: true }, { event: 'model:complete', stream: false, durationMs: 12 });
  const entry = JSON.parse(fs.readFileSync(filename, 'utf8'));
  expect(Object.keys(entry).sort()).toEqual(['durationMs','event','model','stream','timestamp']);
  expect(entry.durationMs).toBe(12); expect(log).toHaveBeenCalledOnce();
});
