import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  KNOWN_APPROVAL_TYPES,
  PERMISSION_MODES,
  PLAN_MODE_DENIAL,
  SENSITIVE_APPROVAL_TYPES,
  normalizePermissionMode,
  permissionModeDecision,
  permissionModeLabel,
} from '../../../src/services/agent/approvalPolicy.js';
import { requestApproval, setApprovalProjectRoot, setGlobalApprovalHandler } from '../../../src/services/agent/approval.js';
import { savePermissionRules } from '../../../src/services/agent/permissionRules.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import { setQAHandler } from '../../../src/services/agent/qa.js';
import { onPermissionModeChange, permissionModePromptNote } from '../../../src/services/agent/permissionMode.js';
import { PLAN_CHOICES, PresentPlanTool } from '../../../src/tools/orchestration/presentPlan.js';

const presentPlanTool = new PresentPlanTool();
import type { PermissionMode } from '../../../src/types/agent.js';
import type { Question } from '../../../src/types/qa.js';

const EDITS = ['file_write', 'file_edit', 'dir_create', 'path_move'] as const;

describe('permissionModeDecision', () => {
  it('Ask mode asks for everything', () => {
    for (const type of KNOWN_APPROVAL_TYPES) expect(permissionModeDecision('ask', type)).toBe('ask');
    for (const type of KNOWN_APPROVAL_TYPES) expect(permissionModeDecision(undefined, type)).toBe('ask');
  });

  it('Accept edits allows the four edit kinds and nothing else', () => {
    for (const type of KNOWN_APPROVAL_TYPES) {
      expect(permissionModeDecision('accept-edits', type)).toBe((EDITS as readonly string[]).includes(type) ? 'allow' : 'ask');
    }
    expect(permissionModeDecision('accept-edits', 'file_delete')).toBe('ask');
    expect(permissionModeDecision('accept-edits', 'shell')).toBe('ask');
  });

  it('Plan blocks every file change and command, and never allows anything', () => {
    for (const type of ['shell', 'file_write', 'file_edit', 'file_delete', 'dir_create', 'path_move']) {
      expect(permissionModeDecision('plan', type)).toBe('block');
    }
    for (const type of KNOWN_APPROVAL_TYPES) expect(permissionModeDecision('plan', type)).not.toBe('allow');
  });

  it('Act allows ordinary kinds but still asks for high-impact ones', () => {
    for (const type of ['shell', ...EDITS, 'agent_handoff']) expect(permissionModeDecision('act', type)).toBe('allow');
    for (const type of ['file_delete', 'desktop_control']) expect(permissionModeDecision('act', type)).toBe('ask');
  });

  it('sensitive and unknown kinds ask in every mode, except a server change, which Plan mode blocks', () => {
    for (const mode of PERMISSION_MODES) {
      for (const type of SENSITIVE_APPROVAL_TYPES) expect(permissionModeDecision(mode, type)).toBe(mode === 'plan' && type === 'server_change' ? 'block' : 'ask');
      for (const type of ['', 'SHELL', 'made_up', '__proto__', 'constructor']) expect(permissionModeDecision(mode, type)).toBe('ask');
    }
  });

  it('an unknown mode behaves like Ask', () => {
    expect(permissionModeDecision('yolo' as PermissionMode, 'shell')).toBe('ask');
    expect(normalizePermissionMode('yolo')).toBe('ask');
    expect(normalizePermissionMode(undefined)).toBe('ask');
    expect(normalizePermissionMode('automatic')).toBe('ask');
    for (const mode of PERMISSION_MODES) expect(normalizePermissionMode(mode)).toBe(mode);
    expect(PERMISSION_MODES.map(permissionModeLabel)).toEqual(['Ask', 'Accept edits', 'Plan', 'Auto', 'Act']);
  });

  it('tells the agent about Plan and Accept edits only', () => {
    expect(permissionModePromptNote('plan')).toMatch(/Plan mode is ON/);
    expect(permissionModePromptNote('accept-edits')).toMatch(/Accept edits is ON/);
    expect(permissionModePromptNote('ask')).toBe('');
    expect(permissionModePromptNote('act')).toBe('');
    expect(permissionModePromptNote(undefined)).toBe('');
  });
});

function agentIn(mode: PermissionMode | undefined, projectRoot: string, extra: Record<string, unknown> = {}) {
  return { sessionName: 'code-1', config: { permissionMode: mode, projectRoot, ...extra } } as any;
}

describe('requestApproval with permission modes', () => {
  let tmpDir: string;
  let asked: string[];

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-modes-'));
    setApprovalProjectRoot(tmpDir);
    asked = [];
    setGlobalApprovalHandler(async type => { asked.push(type); return [false, 'user said no']; });
  });

  afterEach(() => {
    setApprovalProjectRoot(null as any);
    setGlobalApprovalHandler(null as any);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const request = (mode: PermissionMode | undefined, type: any, extra?: Record<string, unknown>) =>
    withParentAgentContext({ agent: agentIn(mode, tmpDir, extra) } as any, () => requestApproval(type, 'details'));

  it('Plan mode blocks edits and commands without asking the user', async () => {
    for (const type of ['shell', 'file_write', 'file_edit', 'file_delete', 'dir_create', 'path_move']) {
      expect(await request('plan', type)).toEqual([false, PLAN_MODE_DENIAL]);
    }
    expect(asked).toEqual([]);
  });

  it('Plan mode wins over an allow rule, an auto-approving helper agent and a missing handler', async () => {
    savePermissionRules(tmpDir, { allow: { shell: true, file_write: true } });
    expect(await request('plan', 'shell')).toEqual([false, PLAN_MODE_DENIAL]);
    expect(await request('plan', 'file_write', { isSubagent: true })).toEqual([false, PLAN_MODE_DENIAL]);
    setGlobalApprovalHandler(null as any);
    expect(await request('plan', 'file_edit')).toEqual([false, PLAN_MODE_DENIAL]);
  });

  it('Plan mode still asks for sensitive kinds', async () => {
    expect(await request('plan', 'web_browser')).toEqual([false, 'user said no']);
    expect(asked).toEqual(['web_browser']);
  });

  it('Accept edits approves edits and asks for commands and deletes', async () => {
    for (const type of EDITS) expect(await request('accept-edits', type)).toEqual([true, 'allowed by permission mode']);
    expect(asked).toEqual([]);
    expect((await request('accept-edits', 'shell'))[0]).toBe(false);
    expect((await request('accept-edits', 'file_delete'))[0]).toBe(false);
    expect(asked).toEqual(['shell', 'file_delete']);
  });

  it('a deny rule still wins over Accept edits and Act', async () => {
    savePermissionRules(tmpDir, { deny: { file_write: ['*'] , shell: ['*'] } });
    expect(await request('accept-edits', 'file_write')).toEqual([false, 'denied by permissions.json']);
    expect(await request('act', 'shell')).toEqual([false, 'denied by permissions.json']);
  });

  it('Act approves ordinary kinds but asks for sensitive and high-impact ones', async () => {
    expect(await request('act', 'shell')).toEqual([true, 'allowed by permission mode']);
    expect((await request('act', 'file_delete'))[0]).toBe(false);
    expect((await request('act', 'app_control'))[0]).toBe(false);
    expect(asked).toEqual(['file_delete', 'app_control']);
  });

  it('Ask mode asks', async () => {
    expect(await request('ask', 'file_edit')).toEqual([false, 'user said no']);
    expect(await request(undefined, 'shell')).toEqual([false, 'user said no']);
    expect(asked).toEqual(['file_edit', 'shell']);
  });
});

describe('present_plan', () => {
  let changes: Array<{ sessionName: string; mode: PermissionMode }>;
  let unsubscribe: () => void;
  let shown: Question[];

  beforeEach(() => {
    changes = [];
    shown = [];
    unsubscribe = onPermissionModeChange(change => changes.push(change));
  });
  afterEach(() => {
    unsubscribe();
    setQAHandler(null as any);
  });

  const answerWith = (answer: string | (() => never)) =>
    setQAHandler(async questions => {
      shown = questions;
      if (typeof answer === 'function') answer();
      return { plan: answer as string };
    });
  const present = (agent: any, plan = '1. Read\n2. Change `a.ts`') =>
    withParentAgentContext({ agent } as any, () => presentPlanTool.invoke({ plan })) as Promise<string>;

  it('shows the plan and switches to Accept edits when approved that way', async () => {
    const agent = agentIn('plan', '/w');
    answerWith(PLAN_CHOICES[0]!.label);
    expect(await present(agent)).toMatch(/^\[PLAN APPROVED\]/);
    expect(shown[0]).toMatchObject({ question: 'Approve this plan?', detail: '1. Read\n2. Change `a.ts`' });
    expect(shown[0]!.options).toEqual(PLAN_CHOICES.map(c => c.label));
    expect(agent.config.permissionMode).toBe('accept-edits');
    expect(changes).toEqual([{ sessionName: 'code-1', mode: 'accept-edits' }]);
  });

  it('switches to Ask when approved with "ask before each change"', async () => {
    const agent = agentIn('plan', '/w');
    answerWith(PLAN_CHOICES[1]!.label);
    expect(await present(agent)).toMatch(/Each change will ask/);
    expect(agent.config.permissionMode).toBe('ask');
  });

  it('keeps Plan mode on "Keep planning", a cancelled dialog and any unexpected answer', async () => {
    for (const answer of [PLAN_CHOICES[2]!.label, '', 'approve', 'Approve', 'yes', () => { throw new Error('cancelled'); }]) {
      const agent = agentIn('plan', '/w');
      answerWith(answer as any);
      expect(await present(agent)).toMatch(/^\[PLAN NOT APPROVED\]/);
      expect(agent.config.permissionMode).toBe('plan');
    }
    expect(changes).toEqual([]);
  });

  it('never switches to Act', () => {
    expect(PLAN_CHOICES.some(choice => choice.mode === 'act')).toBe(false);
  });

  it('does nothing outside Plan mode and for helper agents', async () => {
    answerWith(PLAN_CHOICES[0]!.label);
    const asking = agentIn('ask', '/w');
    expect(await present(asking)).toMatch(/Plan mode is off/);
    expect(asking.config.permissionMode).toBe('ask');

    const helper = agentIn('plan', '/w', { isSubagent: true });
    expect(await present(helper)).toMatch(/primary agent only/);
    expect(helper.config.permissionMode).toBe('plan');
    expect(shown).toEqual([]);
    expect(changes).toEqual([]);
  });

  it('needs an interactive app', async () => {
    setQAHandler(null as any);
    const agent = agentIn('plan', '/w');
    expect(await present(agent)).toMatch(/needs an interactive app/);
    expect(agent.config.permissionMode).toBe('plan');
  });

  it('keeps the user\'s own mode change made while the plan was shown', async () => {
    const agent = agentIn('plan', '/w');
    setQAHandler(async () => { agent.config.permissionMode = 'ask'; return { plan: PLAN_CHOICES[0]!.label }; });
    expect(await present(agent)).toMatch(/^\[PLAN APPROVED\]/);
    expect(agent.config.permissionMode).toBe('ask');
    expect(changes).toEqual([]);
  });
});
