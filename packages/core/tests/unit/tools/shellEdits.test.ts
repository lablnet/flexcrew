import { chmodSync, mkdtempSync, renameSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { wrapAgentTool } from '../../../src/agent/graph/builder.js';
import { DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import { executeToolCommand } from '../../../src/execution/toolContext.js';
import { withToolCancellation } from '../../../src/services/agent/interrupt.js';
import { setGlobalApprovalHandler } from '../../../src/services/agent/approval.js';
import { RunShellTool } from '../../../src/tools/shell/runShell.js';
import { UndoShellEditTool } from '../../../src/tools/shell/undoShellEdit.js';
import type { AgentRuntime } from '../../../src/types/agent_runtime.js';
import { Workspace } from '../../../src/workspace/Workspace.js';

vi.mock('../../../src/execution/toolContext.js', { spy: true });

let root: string;
let agent: AgentRuntime;
const run = new RunShellTool();
const undo = new UndoShellEditTool();

function inBuild<T>(operation: () => T): T {
  return withParentAgentContext({ agent, agentMode: 'build', role: 'coding' }, operation);
}

function trackedEdit() {
  return inBuild(() => run.invoke({
    command: "printf after > a.txt && printf updated > b.txt && exit 7",
    track_files: ['a.txt', 'b.txt'],
  }));
}

function undoId(output: string): string {
  const match = /Undo ID for text edits: ([a-f0-9-]+)/.exec(output);
  if (!match) throw new Error(output);
  return match[1]!;
}

function read(filename: string) {
  return readFileSync(path.join(root, filename), 'utf8');
}

beforeEach(() => {
  vi.mocked(executeToolCommand).mockClear();
  root = mkdtempSync(path.join(tmpdir(), 'flexcrew-shell-edit-'));
  for (const filename of ['a.txt', 'b.txt']) writeFileSync(path.join(root, filename), 'before');
  agent = {
    workspace: new Workspace(root),
    sessionName: 'build-test',
    config: { ...DEFAULT_AGENT_CONFIG, agentMode: 'build', role: 'coding', projectRoot: root },
  } as AgentRuntime;
  setGlobalApprovalHandler(async () => [true, '']);
  vi.mocked(executeToolCommand).mockImplementation(async () => {
    writeFileSync(path.join(root, 'a.txt'), 'after');
    writeFileSync(path.join(root, 'b.txt'), 'updated');
    return { exitCode: 7, tier: 'host', stdout: '', stderr: 'Script failed after writes' };
  });
});

afterEach(() => {
  setGlobalApprovalHandler(null);
  rmSync(root, { recursive: true, force: true });
});

it('reports changes on a nonzero exit and restores them once', async () => {
  const result = await trackedEdit();
  expect(result).toMatch(/^Exit: 7$/m);
  expect(result).toContain('a.txt: text changed');
  expect(result).toContain('b.txt: text changed');
  const id = undoId(result);
  expect(read('a.txt')).toBe('after');
  expect(await inBuild(() => undo.invoke({ undo_id: id }))).toMatch(/^\[OK\]/);
  expect([read('a.txt'), read('b.txt')]).toEqual(['before', 'before']);
  expect(await inBuild(() => undo.invoke({ undo_id: id }))).toContain('unavailable');
});

it('refuses all writes when a target changes during undo approval', async () => {
  const id = undoId(await trackedEdit());
  setGlobalApprovalHandler(async () => {
    writeFileSync(path.join(root, 'b.txt'), 'user edit');
    return [true, ''];
  });
  expect(await inBuild(() => undo.invoke({ undo_id: id }))).toContain('later change to b.txt');
  expect([read('a.txt'), read('b.txt')]).toEqual(['after', 'user edit']);
});

it('rejects ignored targets before executing the command', async () => {
  const approval = vi.fn(async () => [true, '', false] as [boolean, string, boolean]);
  setGlobalApprovalHandler(approval);
  const result = await inBuild(() => run.invoke({ command: 'printf after > a.txt', track_files: ['.env'] }));
  expect(approval).not.toHaveBeenCalled();
  expect(result).toContain('ignored');
  expect(read('a.txt')).toBe('before');
});

it('rejects session drift after shell approval', async () => {
  setGlobalApprovalHandler(async () => {
    agent.sessionName = 'build-other';
    return [true, '', false];
  });
  expect(await trackedEdit()).toContain('Workspace or session changed');
  expect(executeToolCommand).not.toHaveBeenCalled();
});

it('rejects tracked shell calls outside a primary host Build session', async () => {
  const input = { command: 'echo test', track_files: ['a.txt'] };
  const cowork = await withParentAgentContext({ agent, agentMode: 'cowork', role: 'cowork' }, () => run.invoke(input));
  expect(cowork).toContain('primary Build');
  agent.config.isSubagent = true;
  expect(await inBuild(() => run.invoke(input))).toContain('primary Build');
  agent.config.isSubagent = false;
  agent.config.executionTier = 'vm';
  expect(await inBuild(() => run.invoke(input))).toContain('host execution');
  expect(executeToolCommand).not.toHaveBeenCalled();
});

it('blocks overlapping tracked runs and propagates cancellation', async () => {
  const controller = new AbortController();
  const started = Promise.withResolvers<void>();
  vi.mocked(executeToolCommand).mockImplementationOnce(async () => {
    started.resolve();
    await new Promise<void>((resolve) => controller.signal.addEventListener('abort', () => resolve(), { once: true }));
    return { exitCode: 1, tier: 'host', stdout: '', stderr: '' };
  });
  const first = withToolCancellation(controller.signal, trackedEdit);
  const outcome = expect(first).rejects.toMatchObject({ name: 'AbortError' });
  await started.promise;
  expect(await trackedEdit()).toContain('already running');
  controller.abort();
  await outcome;
  expect(await trackedEdit()).toContain('Undo ID');
});

it('preserves unrelated undo records after an identical rewrite and detects later inode changes', async () => {
  const id = undoId(await trackedEdit());
  writeFileSync(path.join(root, 'unrelated.txt'), 'same');
  vi.mocked(executeToolCommand).mockImplementationOnce(async () => {
    writeFileSync(path.join(root, 'unrelated.txt'), 'same');
    return { exitCode: 0, tier: 'host', stdout: '', stderr: '' };
  });
  expect(await inBuild(() => run.invoke({ command: 'rewrite', track_files: ['unrelated.txt', 'unrelated.txt'] })))
    .toContain('No changes observed');
  const replacement = path.join(root, 'replacement.txt');
  writeFileSync(replacement, read('a.txt'));
  renameSync(replacement, path.join(root, 'a.txt'));
  expect(await inBuild(() => undo.invoke({ undo_id: id }))).toContain('later change to a.txt');
});

it.skipIf(process.platform === 'win32')('explains why mode changes cannot be undone', async () => {
  vi.mocked(executeToolCommand).mockImplementationOnce(async () => {
    writeFileSync(path.join(root, 'a.txt'), 'after');
    chmodSync(path.join(root, 'a.txt'), 0o600);
    return { exitCode: 0, tier: 'host', stdout: '', stderr: '' };
  });
  chmodSync(path.join(root, 'a.txt'), 0o644);
  const result = await trackedEdit();
  expect(result).toContain('mode or ownership changed');
  expect(result).not.toContain('Undo ID');
});

it('records rewind preimages and post-edit hooks for both the command and its undo', async () => {
  const hookManager = { triggerPreTool: vi.fn(), triggerPostTool: vi.fn(), triggerPostEdit: vi.fn() };
  const captureContents = vi.fn();
  Object.assign(agent, { role: 'coding', agentMode: 'build', mcpTools: [], hookManager, editSnapshots: { captureContents } });
  const wrappedRun = wrapAgentTool(agent, run);
  const wrappedUndo = wrapAgentTool(agent, undo);
  const id = undoId(await wrappedRun.invoke({ command: 'edit', track_files: ['a.txt', 'b.txt'] }));
  expect(captureContents).toHaveBeenNthCalledWith(
    1, 'run_shell', new Map([['a.txt', 'before'], ['b.txt', 'before']]), undefined,
  );
  expect(await wrappedUndo.invoke({ undo_id: id })).toContain('[OK] Undid shell edits');
  expect(captureContents).toHaveBeenNthCalledWith(
    2, 'undo_shell_edit', new Map([['a.txt', 'after'], ['b.txt', 'updated']]), undefined,
  );
  expect(hookManager.triggerPostEdit.mock.calls).toEqual([['a.txt'], ['b.txt'], ['a.txt'], ['b.txt']]);
});
