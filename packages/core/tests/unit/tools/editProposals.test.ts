import { linkSync, mkdtempSync, symlinkSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createTwoFilesPatch } from 'diff';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setGlobalApprovalHandler } from '../../../src/services/agent/approval.js';
import type { ApprovalHandler } from '../../../src/types/core.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import { wrapAgentTool } from '../../../src/agent/graph/builder.js';
import type { AgentRuntime } from '../../../src/types/agent_runtime.js';
import { CoreTool } from '../../../src/tools/base.js';
import { ApplyProposedEditTool } from '../../../src/tools/patch/applyProposedEdit.js';
import { ProposeEditTool } from '../../../src/tools/patch/proposeEdit.js';
import { Workspace } from '../../../src/workspace/Workspace.js';

const targets = ['index.css', 'main.tsx', 'ChatHeader.tsx'];
const propose = new ProposeEditTool();
const apply = new ApplyProposedEditTool();
let root: string;

function patchFor(filename: string): string {
  return createTwoFilesPatch(`a/${filename}`, `b/${filename}`, 'before\n', 'after\n');
}

function read(filename: string): string {
  return readFileSync(path.join(root, filename), 'utf8');
}

async function preview(files = targets): Promise<{ id: string; diff: string }> {
  const result = await propose.invoke({ unified_diff: files.map(patchFor).join('') });
  const match = /^Proposal ID: ([a-f0-9-]+)\n\n```diff\n([\s\S]+)```$/.exec(result);
  if (!match) throw new Error(result);
  return { id: match[1]!, diff: match[2]! };
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'flexcrew-edit-'));
  CoreTool.setWorkspace(new Workspace(root));
  for (const target of targets) writeFileSync(path.join(root, target), 'before\n');
});

afterEach(() => {
  setGlobalApprovalHandler(null);
  rmSync(root, { recursive: true, force: true });
});

describe('script-generated edit proposals', () => {
  it('shows the exact diff at approval and applies only once', async () => {
    const approval = vi.fn<ApprovalHandler>(async () => [true, '']);
    setGlobalApprovalHandler(approval);
    const { id, diff } = await preview();
    expect(targets.map(read)).toEqual(targets.map(() => 'before\n'));
    expect(await apply.invoke({ proposal_id: id })).toMatch(/^\[OK\]/);
    expect(approval).toHaveBeenCalledWith('file_edit', diff);
    expect(targets.map(read)).toEqual(targets.map(() => 'after\n'));
    expect(await apply.invoke({ proposal_id: id })).toContain('unavailable');
  });

  it('preserves all targets when a user edits one during approval', async () => {
    const { id } = await preview();
    setGlobalApprovalHandler(async () => {
      writeFileSync(path.join(root, targets[2]!), 'user change\n');
      return [true, ''];
    });
    expect(await apply.invoke({ proposal_id: id })).toContain('Proposal is stale');
    expect(targets.map(read)).toEqual(['before\n', 'before\n', 'user change\n']);
  });

  it('leaves all files untouched on denial', async () => {
    const { id } = await preview();
    setGlobalApprovalHandler(async () => [false, 'Denied']);
    expect(await apply.invoke({ proposal_id: id })).toMatch(/^\[DENIED BY USER\]/);
    expect(targets.map(read)).toEqual(targets.map(() => 'before\n'));
  });

  it('reports completed writes when a later write fails', async () => {
    const { id } = await preview();
    const workspace = CoreTool.workspace;
    const write = workspace.writeFile.bind(workspace);
    vi.spyOn(workspace, 'writeFile').mockImplementation((filename, content) =>
      filename === targets[1] ? '[ERROR] Write failed' : write(filename, content));
    setGlobalApprovalHandler(async () => [true, '']);
    expect(await apply.invoke({ proposal_id: id })).toContain('Completed writes: index.css');
    expect(targets.map(read)).toEqual(['after\n', 'before\n', 'before\n']);
  });

  it.each(['missing.ts', '../outside.ts', '.env'])('rejects invalid target %s without writing', async (target) => {
    const result = await propose.invoke({ unified_diff: [targets[0]!, target].map(patchFor).join('') });
    expect(result).toMatch(/^\[ERROR\]/);
    expect(targets.map(read)).toEqual(targets.map(() => 'before\n'));
  });

  it('keeps the single-file replacement input available', async () => {
    setGlobalApprovalHandler(async () => [true, '']);
    const filename = 'new.ts';
    expect(await apply.invoke({ path: filename, new_content: 'created\n' })).toMatch(/^\[OK\]/);
    expect(read(filename)).toBe('created\n');
  });
});

it('rejects staleness before requesting approval', async () => {
  const { id } = await preview();
  writeFileSync(path.join(root, targets[0]!), 'later');
  const handler = vi.fn<ApprovalHandler>(async () => [true, '', false]);
  setGlobalApprovalHandler(handler);
  expect(await apply.invoke({ proposal_id: id })).toContain('stale');
  expect(handler).not.toHaveBeenCalled();
});

it('handles CRLF inputs and rejects unsupported modes and replacement content', async () => {
  writeFileSync(path.join(root, targets[0]!), 'before\r\n');
  const { id } = await preview([targets[0]!]);
  expect(await apply.invoke({ proposal_id: id })).toMatch(/^\[OK\]/);
  expect(read(targets[0]!)).toBe('after\r\n');
  const modePatch = 'diff --git a/main.tsx b/main.tsx\nold mode 100644\nnew mode 100755\n' + patchFor('main.tsx');
  expect(await propose.invoke({ unified_diff: modePatch })).toMatch(/^\[ERROR\]/);
  for (const invalid of ['bad\0data', 'x'.repeat(512_001)]) {
    expect(await propose.invoke({ path: 'main.tsx', new_content: invalid })).toMatch(/^\[ERROR\]/);
  }
});

it.skipIf(process.platform === 'win32')('rejects symbolic and hard-linked targets', async () => {
  symlinkSync('index.css', path.join(root, 'symbolic.css'));
  linkSync(path.join(root, 'index.css'), path.join(root, 'hard.css'));
  for (const filename of ['symbolic.css', 'hard.css']) {
    expect(await propose.invoke({ path: filename, new_content: 'replacement' })).toMatch(/^\[ERROR\]/);
  }
});

it('binds proposals to their session and records only actual writes in the graph wrapper', async () => {
  const hookManager = { triggerPreTool: vi.fn(), triggerPostTool: vi.fn(), triggerPostEdit: vi.fn() };
  const editSnapshots = { captureContents: vi.fn() };
  const agent = {
    workspace: CoreTool.workspace, sessionName: 'build-a', role: 'coding', agentMode: 'build',
    config: { projectRoot: root }, mcpTools: [], hookManager, editSnapshots,
  } as unknown as AgentRuntime;
  const scoped = <T>(operation: () => T) =>
    withParentAgentContext({ agent, role: 'coding', agentMode: 'build' }, operation);
  const { id } = await scoped(() => preview());
  agent.sessionName = 'build-b';
  expect(await scoped(() => apply.invoke({ proposal_id: id }))).toContain('unavailable');
  agent.sessionName = 'build-a';
  const wrapped = wrapAgentTool(agent, apply);
  setGlobalApprovalHandler(async () => [false, '', false]);
  expect(await wrapped.invoke({ proposal_id: id })).toMatch(/^\[DENIED/);
  expect(editSnapshots.captureContents).not.toHaveBeenCalled();
  expect(hookManager.triggerPostEdit).not.toHaveBeenCalled();
  setGlobalApprovalHandler(async () => [true, '', false]);
  expect(await wrapped.invoke({ proposal_id: id })).toMatch(/^\[OK\]/);
  expect(editSnapshots.captureContents).toHaveBeenCalledWith(
    'apply_proposed_edit', new Map(targets.map((filename) => [filename, 'before\n'])), undefined,
  );
  expect(hookManager.triggerPostEdit.mock.calls).toEqual(targets.map((filename) => [filename]));
});

it('refuses a superseded proposal and a workspace switch during approval', async () => {
  const { id: oldId } = await preview();
  const { id } = await preview();
  expect(await apply.invoke({ proposal_id: oldId })).toContain('unavailable');
  const agent = { workspace: CoreTool.workspace, sessionName: 'build-a', config: { projectRoot: root } } as AgentRuntime;
  const scoped = <T>(operation: () => T) =>
    withParentAgentContext({ agent, role: 'coding', agentMode: 'build' }, operation);
  expect(await scoped(() => apply.invoke({ proposal_id: id }))).toContain('unavailable');
  const result = await scoped(() => propose.invoke({ path: 'index.css', new_content: 'new text' }));
  const storedId = /^Proposal ID: ([a-f0-9-]+)/.exec(result)![1]!;
  setGlobalApprovalHandler(async () => {
    agent.workspace = new Workspace(root);
    return [true, '', false];
  });
  expect(await scoped(() => apply.invoke({ proposal_id: storedId }))).toContain('Workspace or session changed');
  expect(read('index.css')).toBe('before\n');
});
