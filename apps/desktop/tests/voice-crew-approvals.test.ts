import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CREW_APPROVAL_ARM_DELAY_MS } from '@flexcrew/core/services/crew/index.js';
import {
  decideCrewApproval,
  MAX_APPROVAL_DETAILS_CHARS,
  summarizeApproval,
  type ShownApproval,
} from '../src/main/crew/crewApprovals.js';
import { registerCrewApprovalHandlers } from '../src/main/ipc/crewApprovalHandlers.js';

const SHOWN_AT = 1_000_000;
const LATER = SHOWN_AT + CREW_APPROVAL_ARM_DELAY_MS;

function shown(type: string, overrides: Partial<ShownApproval['approval']> = {}): ShownApproval {
  return { approval: { ...summarizeApproval({ id: 'a1', type, details: 'run npm test' }), ...overrides }, shownAt: SHOWN_AT };
}

test('summarizeApproval marks only safe, fully visible approvals as Crew-answerable', () => {
  assert.equal(summarizeApproval({ id: 'a', type: 'shell', details: 'ls' }).crewCanAnswer, true);
  for (const type of ['skill_network', 'integration_action', 'filesystem_access', 'app_control', 'web_browser', 'file_delete', 'desktop_control', 'mystery']) {
    assert.equal(summarizeApproval({ id: 'a', type, details: 'x' }).crewCanAnswer, false, type);
  }
  // Details the bubble would truncate must be reviewed in the main window.
  const long = summarizeApproval({ id: 'a', type: 'shell', details: 'x'.repeat(MAX_APPROVAL_DETAILS_CHARS + 1) });
  assert.equal(long.details.length, MAX_APPROVAL_DETAILS_CHARS);
  assert.equal(long.crewCanAnswer, false);
  // Non-string types and missing ids fail closed.
  assert.equal(summarizeApproval({ id: 'a', type: ['shell'], details: 'x' }).crewCanAnswer, false);
  assert.equal(summarizeApproval({ type: 'shell', details: 'x' }).crewCanAnswer, false);
});

test('decideCrewApproval allows once / deny for the shown safe approval', () => {
  assert.deepEqual(decideCrewApproval({ requestedId: 'a1', choice: 'once', shown: shown('shell'), now: LATER }), {
    ok: true,
    id: 'a1',
    choice: 'once',
  });
  assert.deepEqual(decideCrewApproval({ requestedId: 'a1', choice: 'deny', shown: shown('file_edit'), now: LATER }), {
    ok: true,
    id: 'a1',
    choice: 'deny',
  });
});

test('decideCrewApproval refuses "always" and malformed input', () => {
  for (const choice of ['always', 'ONCE', '', null, undefined, 1, { toString: () => 'once' }]) {
    assert.equal(decideCrewApproval({ requestedId: 'a1', choice, shown: shown('shell'), now: LATER }).ok, false);
  }
  for (const requestedId of ['', null, undefined, 7, ['a1'], { id: 'a1' }, 'x'.repeat(500)]) {
    assert.equal(decideCrewApproval({ requestedId, choice: 'once', shown: shown('shell'), now: LATER }).ok, false);
  }
});

test('decideCrewApproval refuses stale, queued or missing approvals', () => {
  assert.equal(decideCrewApproval({ requestedId: 'a1', choice: 'once', shown: null, now: LATER }).ok, false);
  assert.equal(decideCrewApproval({ requestedId: 'other', choice: 'once', shown: shown('shell'), now: LATER }).ok, false);
  assert.equal(decideCrewApproval({ requestedId: 'other', choice: 'deny', shown: shown('shell'), now: LATER }).ok, false);
});

test('decideCrewApproval refuses sensitive types even if the flag were forged', () => {
  for (const type of ['skill_network', 'integration_action', 'filesystem_access', 'app_control', 'web_browser', 'file_delete', 'desktop_control', 'mystery']) {
    for (const choice of ['once', 'deny']) {
      const decision = decideCrewApproval({ requestedId: 'a1', choice, shown: shown(type, { crewCanAnswer: true }), now: LATER });
      assert.equal(decision.ok, false, `${type}/${choice}`);
    }
  }
  // A safe type the host did not flag (e.g. truncated details) is refused too.
  assert.equal(
    decideCrewApproval({ requestedId: 'a1', choice: 'once', shown: shown('shell', { crewCanAnswer: false }), now: LATER }).ok,
    false
  );
});

test('decideCrewApproval enforces the arm delay for approving but not for denying', () => {
  const early = SHOWN_AT + CREW_APPROVAL_ARM_DELAY_MS - 1;
  assert.equal(decideCrewApproval({ requestedId: 'a1', choice: 'once', shown: shown('shell'), now: early }).ok, false);
  assert.equal(decideCrewApproval({ requestedId: 'a1', choice: 'deny', shown: shown('shell'), now: early }).ok, true);
});

test('crew:resolve-approval handler resolves only accepted decisions', async () => {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const resolved: Array<[string, string]> = [];
  let current: ShownApproval | null = shown('shell');
  registerCrewApprovalHandlers((channel, handler) => handlers.set(channel, handler as never), {
    shownApproval: () => current,
    resolveApproval: (id, choice) => resolved.push([id, choice]),
    now: () => LATER,
  });
  const handler = handlers.get('crew:resolve-approval');
  assert.ok(handler);

  assert.throws(() => handler({}, 'a1', 'always'), /only allow once or deny/);
  assert.throws(() => handler({}, 'stale', 'once'), /no longer waiting/);
  assert.equal(handler({}, 'a1', 'once'), true);
  current = shown('integration_action', { crewCanAnswer: true });
  assert.throws(() => handler({}, 'a1', 'deny'), /closer look/);
  assert.deepEqual(resolved, [['a1', 'once']]);
});
