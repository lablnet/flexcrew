import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { z } from 'zod';
import { abortScopeRun, beginScopeRun, createAgentScope, currentAgentScope, withAgentScope, type AgentScope } from '../../../src/agent/scope.js';
import { requestApproval, setApprovalProjectRoot, setGlobalApprovalHandler } from '../../../src/services/agent/approval.js';
import { abortRun, clearRunSignal, createRunSignal, currentToolSignal, isRunAborted } from '../../../src/services/agent/interrupt.js';
import { applyTodoUpdates, clearSessionTodos, getSessionTodos, setSessionTodos } from '../../../src/services/agent/taskTodoRegistry.js';
import { getQAHandler, setQAHandler } from '../../../src/services/agent/qa.js';
import { getVmBridge, setVmBridge } from '../../../src/services/bridge/vmBridge.js';
import { getDesktopBridge, setDesktopBridge } from '../../../src/services/bridge/desktopBridge.js';
import { getDesktopControlBridge, setDesktopControlBridge } from '../../../src/services/bridge/desktopControlBridge.js';
import { CoreTool } from '../../../src/tools/base.js';
import { Workspace } from '../../../src/workspace/Workspace.js';

/** Lets two "turns" interleave at a known point. */
function gate() {
  let open!: () => void;
  const wait = new Promise<void>(resolve => { open = resolve; });
  return { wait, open };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

class WorkspaceProbe extends CoreTool {
  name = 'probe';
  description = 'probe';
  schema = z.object({});
  async _call(): Promise<string> { return this.workspace.root; }
}

afterEach(() => {
  setGlobalApprovalHandler(null);
  setApprovalProjectRoot(null as any);
  setQAHandler(null as any);
  setVmBridge(null);
  setDesktopBridge(null);
  setDesktopControlBridge(null);
  clearRunSignal();
  clearSessionTodos();
});

describe('AgentScope', () => {
  it('is visible to everything a turn awaits and to nothing outside it', async () => {
    const scope = createAgentScope({ sessionName: 'code-a' });
    expect(currentAgentScope()).toBeUndefined();
    await withAgentScope(scope, async () => {
      expect(currentAgentScope()).toBe(scope);
      await tick();
      await Promise.all([tick(), (async () => { await tick(); expect(currentAgentScope()).toBe(scope); })()]);
      expect(currentAgentScope()).toBe(scope);
    });
    expect(currentAgentScope()).toBeUndefined();
  });

  it('two interleaved turns never see each other\'s approvals', async () => {
    const asked: string[] = [];
    const a = createAgentScope({ sessionName: 'code-a', approvalHandler: async (type, details) => { asked.push(`a:${type}:${details}`); return [true, 'a approved', false]; } });
    const b = createAgentScope({ sessionName: 'code-b', approvalHandler: async (type, details) => { asked.push(`b:${type}:${details}`); return [false, 'b denied', false]; } });
    const first = gate();
    const second = gate();

    const turnA = withAgentScope(a, async () => {
      await first.wait;
      const result = await requestApproval('shell', 'from a');
      second.open();
      return result;
    });
    const turnB = withAgentScope(b, async () => {
      first.open();
      await second.wait;
      return requestApproval('shell', 'from b');
    });

    expect(await turnA).toEqual([true, 'a approved']);
    expect(await turnB).toEqual([false, 'b denied']);
    expect(asked).toEqual(['a:shell:from a', 'b:shell:from b']);
  });

  it('a scope without a handler falls back to the process handler; null means nobody can approve', async () => {
    setGlobalApprovalHandler(async () => [true, 'global', false]);
    const inherits = createAgentScope({ sessionName: 'code-a' });
    const none = createAgentScope({ sessionName: 'code-b', approvalHandler: null });
    expect(await withAgentScope(inherits, () => requestApproval('shell', 'x'))).toEqual([true, 'global']);
    // No handler: ordinary kinds auto-approve as before, kinds that need a person are refused.
    expect(await withAgentScope(none, () => requestApproval('shell', 'x'))).toEqual([true, 'auto-approved']);
    expect((await withAgentScope(none, () => requestApproval('web_browser', 'x')))[0]).toBe(false);
  });

  it('uses each scope\'s own project rules', async () => {
    const roots = ['a', 'b'].map(name => fs.mkdtempSync(path.join(os.tmpdir(), `flexcrew-scope-${name}-`)));
    try {
      const { savePermissionRules } = await import('../../../src/services/agent/permissionRules.js');
      savePermissionRules(roots[0]!, { deny: { shell: ['*'] } });
      const handler = async () => [true, 'asked', false] as [boolean, string, boolean];
      const a = createAgentScope({ sessionName: 'code-a', approvalProjectRoot: roots[0], approvalHandler: handler });
      const b = createAgentScope({ sessionName: 'code-b', approvalProjectRoot: roots[1], approvalHandler: handler });
      expect(await withAgentScope(a, () => requestApproval('shell', 'ls'))).toEqual([false, 'denied by permissions.json']);
      expect(await withAgentScope(b, () => requestApproval('shell', 'ls'))).toEqual([true, 'asked']);
    } finally {
      roots.forEach(root => fs.rmSync(root, { recursive: true, force: true }));
    }
  });

  it('Stop in one chat leaves the other running', async () => {
    const a = createAgentScope({ sessionName: 'code-a' });
    const b = createAgentScope({ sessionName: 'code-b' });
    const signals: Record<string, AbortSignal | undefined> = {};
    const started = gate();
    const stopped = gate();

    const turn = (scope: AgentScope, key: string) => withAgentScope(scope, async () => {
      signals[key] = createRunSignal();
      expect(currentToolSignal()).toBe(signals[key]);
      if (key === 'b') started.open();
      await stopped.wait;
      return { aborted: isRunAborted(), toolSignalAborted: currentToolSignal()?.aborted };
    });
    const turnA = turn(a, 'a');
    const turnB = turn(b, 'b');
    await started.wait;

    // The host stops chat A from outside its turn.
    abortScopeRun(a);
    stopped.open();

    expect(await turnA).toEqual({ aborted: true, toolSignalAborted: true });
    expect(await turnB).toEqual({ aborted: false, toolSignalAborted: false });
    expect(signals.a).not.toBe(signals.b);
  });

  it('a stopped scope refuses approvals as interrupted; the other still asks', async () => {
    const handler = async () => [true, 'ok', false] as [boolean, string, boolean];
    const a = createAgentScope({ sessionName: 'code-a', approvalHandler: handler });
    const b = createAgentScope({ sessionName: 'code-b', approvalHandler: handler });
    beginScopeRun(a);
    beginScopeRun(b);
    abortScopeRun(a);
    expect(await withAgentScope(a, () => requestApproval('shell', 'x'))).toEqual([false, 'interrupted']);
    expect(await withAgentScope(b, () => requestApproval('shell', 'x'))).toEqual([true, 'ok']);
  });

  it('abortRun and clearRunSignal inside a scope act on that scope only', async () => {
    const a = createAgentScope({ sessionName: 'code-a' });
    const outside = createRunSignal();
    await withAgentScope(a, async () => {
      const inside = createRunSignal();
      abortRun();
      expect(inside.aborted).toBe(true);
      clearRunSignal();
      expect(a.runController).toBeNull();
    });
    expect(outside.aborted).toBe(false);
    expect(currentToolSignal()).toBe(outside);
    // A new turn in a chat stops that chat's earlier turn, nothing else.
    const first = beginScopeRun(a);
    const second = beginScopeRun(a);
    expect(first.aborted).toBe(true);
    expect(second.aborted).toBe(false);
    expect(outside.aborted).toBe(false);
  });

  it('keeps a task list per chat', async () => {
    const a = createAgentScope({ sessionName: 'code-a' });
    const b = createAgentScope({ sessionName: 'code-b' });
    setSessionTodos([{ id: 'g', content: 'global', status: 'pending' }]);
    const mid = gate();
    const turnA = withAgentScope(a, async () => {
      setSessionTodos([{ id: '1', content: 'a task', status: 'pending' }]);
      await mid.wait;
      applyTodoUpdates([{ id: '1', content: 'a task', status: 'completed' }]);
      return getSessionTodos();
    });
    const turnB = withAgentScope(b, async () => {
      expect(getSessionTodos()).toEqual([]);
      setSessionTodos([{ id: '1', content: 'b task', status: 'in_progress' }]);
      mid.open();
      await tick();
      return getSessionTodos();
    });
    expect(await turnA).toEqual([{ id: '1', content: 'a task', status: 'completed' }]);
    expect(await turnB).toEqual([{ id: '1', content: 'b task', status: 'in_progress' }]);
    expect(getSessionTodos()).toEqual([{ id: 'g', content: 'global', status: 'pending' }]);
    expect(a.todos).toHaveLength(1);
  });

  it('gives tools the workspace of their own chat', async () => {
    const dirs = ['a', 'b', 'g'].map(name => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `flexcrew-ws-${name}-`))));
    try {
      CoreTool.setWorkspace(new Workspace(dirs[2]!));
      const probe = new WorkspaceProbe();
      const a = createAgentScope({ sessionName: 'code-a', workspace: new Workspace(dirs[0]!) });
      const b = createAgentScope({ sessionName: 'code-b', workspace: new Workspace(dirs[1]!) });
      const [fromA, fromB] = await Promise.all([
        withAgentScope(a, async () => { await tick(); return probe.invoke({}); }),
        withAgentScope(b, () => probe.invoke({})),
      ]);
      expect(fromA).toBe(dirs[0]);
      expect(fromB).toBe(dirs[1]);
      expect(await probe.invoke({})).toBe(dirs[2]);
    } finally {
      dirs.forEach(dir => fs.rmSync(dir, { recursive: true, force: true }));
    }
  });

  it('routes questions and bridges per chat, with the process-wide ones as fallback', async () => {
    const globalQa = async () => ({ q: 'global' });
    const scopedQa = async () => ({ q: 'scoped' });
    setQAHandler(globalQa);
    const globalVm = { isolation: 'native-vm' } as any;
    const scopedVm = { isolation: 'native-vm' } as any;
    setVmBridge(globalVm);
    const desktop = { notify: async () => true } as any;
    setDesktopBridge(desktop);
    const control = {} as any;
    setDesktopControlBridge(control);

    const scoped = createAgentScope({ sessionName: 'cowork-a', qaHandler: scopedQa, bridges: { vm: scopedVm, desktop: null } });
    const plain = createAgentScope({ sessionName: 'cowork-b' });
    withAgentScope(scoped, () => {
      expect(getQAHandler()).toBe(scopedQa);
      expect(getVmBridge()).toBe(scopedVm);
      // Explicitly none for this chat.
      expect(getDesktopBridge()).toBeNull();
      expect(getDesktopControlBridge()).toBe(control);
    });
    withAgentScope(plain, () => {
      expect(getQAHandler()).toBe(globalQa);
      expect(getVmBridge()).toBe(globalVm);
      expect(getDesktopBridge()).toBe(desktop);
    });
    expect(getQAHandler()).toBe(globalQa);
    expect(getVmBridge()).toBe(globalVm);
  });

  it('copies the bridges it is given, so chats cannot change each other\'s', () => {
    const bridges = { vm: null };
    const a = createAgentScope({ sessionName: 'a', bridges });
    a.bridges.vm = { isolation: 'native-vm' } as any;
    expect(bridges.vm).toBeNull();
  });
});
