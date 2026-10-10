import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  NESTED_SESSION_LIMITS, nestedSessionApprovalText, nestedSessionRefusal, nestedSessionReport, normalizeNestedSessionRequest,
  parseNestedSessionCard, setNestedSessionStarter, type NestedSessionRequest, type NestedSessionStarter,
} from '../../../src/services/sessions/nestedSession.js';
import { ChatPlaceStore } from '../../../src/services/sessions/chatPlaces.js';
import { StartSessionTool } from '../../../src/tools/sessions/sessionTools.js';
import { CHAT_CARD_LANGUAGE, NESTED_SESSION_CARD, chatCardBlockIn, parseChatCard } from '../../../src/services/cards/chatCards.js';
import { setGlobalApprovalHandler } from '../../../src/services/agent/approval.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import { createAgentScope, currentAgentScope, withAgentScope } from '../../../src/agent/scope.js';
import { permissionModeDecision, requiresExplicitDecision } from '../../../src/services/agent/approvalPolicy.js';

afterEach(() => { setNestedSessionStarter(null); setGlobalApprovalHandler(null); });

const open = { name: 'code-1', mode: 'build', remote: false };
const facts = { open, fromSession: 'code-1', fromNested: false, atCap: false };

describe('nestedSessionRefusal', () => {
  it('allows the open Code or Cowork chat', () => {
    expect(nestedSessionRefusal(facts)).toBeNull();
    expect(nestedSessionRefusal({ ...facts, open: { name: 'cowork-1', mode: 'cowork', remote: false }, fromSession: 'cowork-1' })).toBeNull();
  });
  it('refuses when nothing is open, another chat is open, the kind is wrong, on another machine, from a nested chat and at the cap', () => {
    expect(nestedSessionRefusal({ ...facts, open: undefined })).toContain('not ready');
    expect(nestedSessionRefusal({ ...facts, fromSession: 'code-2' })).toContain('open in the main window');
    expect(nestedSessionRefusal({ ...facts, open: { name: 'chat-1', mode: 'chat', remote: false }, fromSession: 'chat-1' })).toContain('Code or Cowork');
    expect(nestedSessionRefusal({ ...facts, open: { ...open, remote: true } })).toContain('another machine');
    expect(nestedSessionRefusal({ ...facts, fromNested: true })).toContain('cannot start nested chats');
    expect(nestedSessionRefusal({ ...facts, atCap: true })).toContain('Too many');
  });
});

describe('request, approval text, card and report', () => {
  it('refuses a request without a title or prompt, and a slash command', () => {
    expect(normalizeNestedSessionRequest({ title: 'T', prompt: '' })).toBeNull();
    expect(normalizeNestedSessionRequest({ title: 'T', prompt: '/compact' })).toBeNull();
    expect(normalizeNestedSessionRequest({ title: ' Fix  login ', prompt: 'do it', worktree: true })).toEqual({ title: 'Fix login', prompt: 'do it', worktree: true });
  });
  it('shows the title and the task, and cuts a very long task', () => {
    const text = nestedSessionApprovalText({ title: 'Fix login', prompt: 'x'.repeat(NESTED_SESSION_LIMITS.approvalPromptChars + 50), worktree: true });
    expect(text).toContain('[start nested chat] Fix login');
    expect(text).toContain('own Git worktree');
    expect(text).toContain('50 more characters');
  });
  it('validates card data', () => {
    expect(parseNestedSessionCard({ sessionName: 'code-123', title: ' Fix\nlogin ' })).toEqual({ sessionName: 'code-123', title: 'Fix login' });
    for (const bad of [null, {}, { sessionName: '../x', title: 'T' }, { sessionName: 'code 1', title: 'T' }, { sessionName: 'code-1', title: '' }, { sessionName: 'code-1', title: 'x'.repeat(201) }, { sessionName: 'a'.repeat(300), title: 'T' }]) {
      expect(parseNestedSessionCard(bad)).toBeNull();
    }
  });
  it('reports the last reply, cut when long, and says so when there is none', () => {
    expect(nestedSessionReport('Fix login', '  done  ')).toContain('Its last reply:\n\ndone');
    expect(nestedSessionReport('Fix login', null)).toContain('without a reply');
    expect(nestedSessionReport('T', 'y'.repeat(NESTED_SESSION_LIMITS.reportChars + 7))).toContain('7 more characters');
  });
});

describe('approval kind', () => {
  it('asks by default, is blocked from nothing by Plan mode, and Act mode may skip it', () => {
    expect(permissionModeDecision('ask', 'start_session')).toBe('ask');
    expect(permissionModeDecision('accept-edits', 'start_session')).toBe('ask');
    expect(permissionModeDecision('auto', 'start_session')).toBe('ask');
    expect(permissionModeDecision('plan', 'start_session')).toBe('ask');
    expect(permissionModeDecision('act', 'start_session')).toBe('allow');
    expect(requiresExplicitDecision('start_session')).toBe(false);
  });
});

describe('ChatPlaceStore nested link', () => {
  it('marks a nested chat, keeps the mark when the parent is deleted, and a fork has none', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-nested-'));
    try {
      const store = new ChatPlaceStore(path.join(dir, 'chat-places.json'));
      store.setParent('code-2', 'code-1', { nested: true });
      store.setParent('code-3', 'code-1');
      expect(store.get('code-2')).toEqual({ parent: 'code-1', nested: true });
      expect(store.get('code-3')).toEqual({ parent: 'code-1' });
      expect(new ChatPlaceStore(path.join(dir, 'chat-places.json')).get('code-2')).toEqual({ parent: 'code-1', nested: true });
      store.remove('code-1');
      expect(store.get('code-2')).toEqual({ nested: true });
      expect(store.get('code-3')).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('start_session', () => {
  const input = { title: 'Fix login', prompt: 'Fix the login bug in src/auth.', worktree: true };
  const agent = (extra: Record<string, unknown> = {}) => ({ agent: { sessionName: 'code-1', config: { sessionName: 'code-1', permissionMode: 'ask', ...extra } }, role: 'code', agentMode: 'build' }) as never;

  function fakeStarter(refusal: string | null = null) {
    const calls: Array<{ from: string; request: NestedSessionRequest; scoped: boolean }> = [];
    const starter: NestedSessionStarter = {
      refusal: () => refusal,
      start: async (from, request) => {
        calls.push({ from, request, scoped: currentAgentScope() !== undefined });
        return { status: 'started', sessionName: 'code-99', title: request.title, worktree: request.worktree };
      },
    };
    setNestedSessionStarter(starter);
    return calls;
  }

  it('says where it works when no host provides it', async () => {
    expect(await new StartSessionTool().invoke(input)).toContain('desktop app');
  });

  it('asks, starts outside the calling chat\'s scope, and returns a card', async () => {
    const calls = fakeStarter();
    const asked: string[] = [];
    setGlobalApprovalHandler(async (type, details) => { asked.push(`${type}|${details}`); return [true, '', false]; });
    const scope = createAgentScope({ sessionName: 'code-1' });
    const out = await withAgentScope(scope, () => withParentAgentContext(agent(), () => new StartSessionTool().invoke(input)));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('start_session|[start nested chat] Fix login');
    expect(calls).toEqual([{ from: 'code-1', request: { title: 'Fix login', prompt: input.prompt, worktree: true }, scoped: false }]);
    expect(out).toContain('[OK]');
    const block = chatCardBlockIn(out)!;
    const card = parseChatCard(CHAT_CARD_LANGUAGE, block.slice(CHAT_CARD_LANGUAGE.length + 4, -4));
    expect(card).toEqual({ type: NESTED_SESSION_CARD, data: { sessionName: 'code-99', title: 'Fix login' } });
  });

  it('starts nothing when the user says no', async () => {
    const calls = fakeStarter();
    setGlobalApprovalHandler(async () => [false, '', false]);
    const out = await withParentAgentContext(agent(), () => new StartSessionTool().invoke(input));
    expect(out).toContain('[DENIED BY USER]');
    expect(calls).toHaveLength(0);
  });

  it('does not ask about something the host refuses', async () => {
    const calls = fakeStarter('Too many chats are already running.');
    let asked = 0;
    setGlobalApprovalHandler(async () => { asked++; return [true, '', false]; });
    const out = await withParentAgentContext(agent(), () => new StartSessionTool().invoke(input));
    expect(out).toContain('[NOT STARTED] Too many');
    expect(asked).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it('is refused for helper agents and in Side Chat, and for a slash-command prompt', async () => {
    const calls = fakeStarter();
    setGlobalApprovalHandler(async () => [true, '', false]);
    expect(await withParentAgentContext(agent({ isSubagent: true }), () => new StartSessionTool().invoke(input))).toContain('primary Code and Cowork');
    const side = { agent: { sessionName: 'code-1#side', config: { sessionName: 'code-1' }, conversationBranch: { parentSessionName: 'code-1' } }, role: 'code', agentMode: 'build' } as never;
    expect(await withParentAgentContext(side, () => new StartSessionTool().invoke(input))).toContain('Side Chat');
    expect(await withParentAgentContext(agent(), () => new StartSessionTool().invoke({ title: 'T', prompt: '/compact' }))).toContain('[ERROR]');
    expect(calls).toHaveLength(0);
  });

  it('Plan mode does not start one without asking', async () => {
    const calls = fakeStarter();
    let asked = 0;
    setGlobalApprovalHandler(async () => { asked++; return [false, '', false]; });
    await withParentAgentContext(agent({ permissionMode: 'plan' }), () => new StartSessionTool().invoke(input));
    expect(asked).toBe(1);
    expect(calls).toHaveLength(0);
  });
});
