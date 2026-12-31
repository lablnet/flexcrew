import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';
import { getAgentTools, wrapAgentTool } from '../../../src/agent/graph/builder.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import { applyRolePolicy } from '../../../src/agent/roles.js';
import { createAgentScope } from '../../../src/agent/scope.js';
import { clearAutoDecisions } from '../../../src/services/agent/autoClassifier.js';
import { forgetBackgroundWork } from '../../../src/services/agent/backgroundWork.js';
import { savePermissionRules } from '../../../src/services/agent/permissionRules.js';
import { activeTasks, watchedTasks } from '../../../src/services/tasks/activeTasks.js';
import { startBackgroundCommand } from '../../../src/services/tasks/backgroundCommands.js';
import { StartBackgroundTaskTool } from '../../../src/tools/task/startBackgroundTask.js';
import type { AgentConfig, ApprovalHandler } from '../../../src/types/core.js';
import type { AgentRuntime } from '../../../src/types/agent_runtime.js';
import { Workspace } from '../../../src/workspace/Workspace.js';

// Observe real launches. The blocked command below only prints the dangerous pattern as text.
vi.mock('../../../src/services/tasks/backgroundCommands.js', { spy: true });
// There are no private skill packages in the fixture. Do not inherit the developer's installed
// skill roots, which would require a nested OS sandbox just to write the harmless marker.
vi.mock('../../../src/services/skills/SkillProtection.js', async importOriginal => ({
  ...await importOriginal<typeof import('../../../src/services/skills/SkillProtection.js')>(),
  getProtectedSkillRoots: () => [],
}));

const marker = 'background-marker.txt';
const command = `echo approved > ${marker}`;
const blockedCommand = `echo 'rm -rf /' > ${marker}`;
const sessionName = 'background-policy-test';
const approval = vi.fn<ApprovalHandler>();
let root: string;

function agentFor(overrides: Partial<AgentConfig> = {}): AgentRuntime {
  const role = overrides.role ?? 'coding';
  const agentMode = overrides.agentMode ?? 'build';
  const workspace = new Workspace(root);
  return {
    role, agentMode, sessionName, workspace,
    config: applyRolePolicy(role, { ...DEFAULT_AGENT_CONFIG, projectRoot: root, role, agentMode, permissionMode: 'ask', ...overrides }),
    scope: createAgentScope({ sessionName, workspace, approvalHandler: approval }),
    context: { state: { messages: [] } },
    extraTools: [], mcpTools: [],
    hookManager: { triggerPreTool: vi.fn(), triggerPostTool: vi.fn() },
  } as unknown as AgentRuntime;
}

function invoke(agent: AgentRuntime, name: string, args: Record<string, unknown>) {
  const tool = getAgentTools(agent).find(candidate => candidate.name === name);
  if (!tool) throw new Error(`Tool ${name} is not offered`);
  return wrapAgentTool(agent, tool).invoke(args);
}

function expectNoLaunch(): void {
  expect(startBackgroundCommand).not.toHaveBeenCalled();
  expect(existsSync(path.join(root, marker))).toBe(false);
}

async function expectMarker(): Promise<void> {
  await vi.waitFor(() => expect(existsSync(path.join(root, marker))).toBe(true));
  await vi.waitFor(() => expect(watchedTasks.size).toBe(0));
  expect(startBackgroundCommand).toHaveBeenCalledTimes(1);
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), 'flexcrew-bg-policy-')));
  vi.stubEnv('FLEXCREW_HOME', path.join(root, 'home'));
  approval.mockReset().mockResolvedValue([false, 'user said no', false]);
  vi.mocked(startBackgroundCommand).mockClear();
  activeTasks.clear();
  watchedTasks.clear();
  forgetBackgroundWork(sessionName);
  clearAutoDecisions(sessionName);
});

afterEach(async () => {
  // Even a regression can only launch our short harmless commands. Let them close before cleanup.
  await vi.waitFor(() => expect(watchedTasks.size).toBe(0));
  activeTasks.clear();
  forgetBackgroundWork(sessionName);
  clearAutoDecisions(sessionName);
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe('background command authorization', () => {
  it('asks once in Ask mode and does not start a denied command', async () => {
    expect(await invoke(agentFor(), 'start_background_task', { command })).toMatch(/^\[DENIED BY USER\]/);
    expect(approval).toHaveBeenCalledExactlyOnceWith('shell', command);
    expectNoLaunch();
  });

  it('starts an approved command in Ask mode after asking once', async () => {
    approval.mockResolvedValue([true, 'approved', false]);
    expect(await invoke(agentFor(), 'start_background_task', { command })).toMatch(/^\[OK\]/);
    expect(approval).toHaveBeenCalledExactlyOnceWith('shell', command);
    await expectMarker();
  });

  it('blocks Plan mode before an allow rule or the user approval handler', async () => {
    savePermissionRules(root, { allow: { shell: true } });
    expect(await invoke(agentFor({ permissionMode: 'plan' }), 'start_background_task', { command })).toContain('Plan mode is on');
    expect(approval).not.toHaveBeenCalled();
    expectNoLaunch();
  });

  it.each(['ask', 'act'] as const)('honors a saved deny rule in %s mode', async permissionMode => {
    savePermissionRules(root, { deny: { shell: [marker] } });
    expect(await invoke(agentFor({ permissionMode }), 'start_background_task', { command })).toContain('denied by permissions.json');
    expect(approval).not.toHaveBeenCalled();
    expectNoLaunch();
  });

  it('honors Act mode without asking again', async () => {
    expect(await invoke(agentFor({ permissionMode: 'act' }), 'start_background_task', { command })).toMatch(/^\[OK\]/);
    expect(approval).not.toHaveBeenCalled();
    await expectMarker();
  });

  it('honors a saved allow rule in Ask mode', async () => {
    savePermissionRules(root, { allow: { shell: [marker] } });
    expect(await invoke(agentFor(), 'start_background_task', { command })).toMatch(/^\[OK\]/);
    expect(approval).not.toHaveBeenCalled();
    await expectMarker();
  });

  it('uses the Auto mode rules to ask before a file-writing redirect', async () => {
    const agent = agentFor({ permissionMode: 'auto' });
    approval.mockResolvedValue([true, 'approved', false]);
    expect(await invoke(agent, 'start_background_task', { command })).toMatch(/^\[OK\]/);
    expect(approval).toHaveBeenCalledExactlyOnceWith('shell', command);
    await expectMarker();
  });

  it.each(['ask', 'plan'] as const)('does not offer the tool to Cowork in %s mode, and refuses even a direct call', async permissionMode => {
    const agent = agentFor({ role: 'cowork', agentMode: 'cowork', permissionMode });
    expect(getAgentTools(agent).map(tool => tool.name)).not.toContain('start_background_task');
    const result = await withParentAgentContext({ agent, role: agent.role, agentMode: agent.agentMode }, () => new StartBackgroundTaskTool().invoke({ command }));
    expect(result).toMatch(/^\[ERROR\].*host/i);
    expect(approval).not.toHaveBeenCalled();
    expectNoLaunch();
  });

  it('refuses a direct Cowork call even if the execution tier was overridden to host', async () => {
    const agent = agentFor({ role: 'cowork', agentMode: 'cowork', executionTier: 'host', permissionMode: 'act' });
    const result = await withParentAgentContext({ agent, role: agent.role, agentMode: agent.agentMode }, () => new StartBackgroundTaskTool().invoke({ command }));
    expect(result).toMatch(/^\[ERROR\].*host/i);
    expect(approval).not.toHaveBeenCalled();
    expectNoLaunch();
  });

  it.each([{ executionTier: 'vm' }, { executionTier: 'docker' }, { executionTier: 'host', remote: { connection: { id: 'conn-12345678', name: 'test', host: 'example.invalid', kind: 'ssh' }, folder: '/remote' } }] satisfies Partial<AgentConfig>[])('refuses local background execution with %j', async config => {
    expect(await invoke(agentFor(config), 'start_background_task', { command })).toMatch(/^\[ERROR\].*host/i);
    expect(approval).not.toHaveBeenCalled();
    expectNoLaunch();
  });

  it('checks the command policy before asking for approval', async () => {
    approval.mockResolvedValue([true, 'approved', false]);
    expect(await invoke(agentFor(), 'start_background_task', { command: blockedCommand })).toMatch(/^\[POLICY BLOCKED\]/);
    expect(approval).not.toHaveBeenCalled();
    expectNoLaunch();
  });

  it('checks the same policy for run_shell with run_in_background', async () => {
    approval.mockResolvedValue([true, 'approved', false]);
    expect(await invoke(agentFor(), 'run_shell', { command: blockedCommand, run_in_background: true })).toMatch(/^\[POLICY BLOCKED\]/);
    expectNoLaunch();
  });

  it('asks exactly once for run_shell with run_in_background', async () => {
    approval.mockResolvedValue([true, 'approved', false]);
    expect(await invoke(agentFor(), 'run_shell', { command, run_in_background: true })).toMatch(/^\[STARTED\]/);
    expect(approval).toHaveBeenCalledExactlyOnceWith('shell', command);
    await expectMarker();
  });
});
