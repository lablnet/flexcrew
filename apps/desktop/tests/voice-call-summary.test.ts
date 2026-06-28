import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExternalTurn, ExternalTurnResult } from '@flexcrew/core/agent/lifecycle/externalTurns.js';
import { parseCallSummaryInput } from '../src/main/ipc/voiceSchemas.js';
import { createCallSummaryService, type CallSummaryDeps } from '@flexcrew/core/services/voice/server/index.js';

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');
const realCall = [
  { role: 'user' as const, text: `Plan the launch ${words(15)}` },
  { role: 'assistant' as const, text: `Sure ${words(15)}` },
];

/** Host fakes: one active chat whose agent answers `answer`, recording every history write. */
function harness(overrides: Partial<CallSummaryDeps> & { answer?: () => Promise<string>; session?: () => string } = {}) {
  const written: ExternalTurn[] = [];
  const prompts: string[] = [];
  const session = overrides.session ?? (() => 'chat-1');
  const deps: CallSummaryDeps = {
    isEnabled: () => true,
    activeAgent: () => ({
      get sessionName() { return session(); },
      askSideQuestion: async (prompt: string) => {
        prompts.push(prompt);
        return overrides.answer ? overrides.answer() : '**Summary**\n- Planned the launch';
      },
    }),
    appendExternalTurn: (turn): ExternalTurnResult => {
      written.push(turn);
      return { status: 'appended', id: 'm1' };
    },
    log: () => {},
    ...overrides,
  };
  return { service: createCallSummaryService(deps), written, prompts };
}

test('a real call adds one recognisable assistant note to the same chat', async () => {
  const { service, written, prompts } = harness();
  const result = await service.summarize({ sessionName: 'chat-1', entries: realCall, durationSeconds: 240 });
  assert.deepEqual(result, { added: true });
  assert.equal(written.length, 1);
  assert.equal(written[0]!.role, 'assistant');
  assert.equal(written[0]!.source, 'voice-summary');
  assert.match(written[0]!.text, /^\*\*📞 Call summary\*\* · 4 min\n\n\*\*Summary\*\*/u);
  assert.match(prompts[0]!, /You: Plan the launch/);
});

test('nothing is written when the setting is off, the call was tiny or the model said nothing', async () => {
  const off = harness({ isEnabled: () => false });
  assert.deepEqual(await off.service.summarize({ sessionName: 'chat-1', entries: realCall }), { added: false, reason: 'disabled' });

  const tiny = harness();
  const hello = [{ role: 'user' as const, text: 'hello' }, { role: 'assistant' as const, text: 'hi' }];
  assert.deepEqual(await tiny.service.summarize({ sessionName: 'chat-1', entries: hello }), { added: false, reason: 'too-short' });
  assert.equal(tiny.prompts.length, 0, 'no model call for a tiny call');

  const blank = harness({ answer: async () => '   ' });
  assert.deepEqual(await blank.service.summarize({ sessionName: 'chat-1', entries: realCall }), { added: false, reason: 'empty' });
  assert.equal(off.written.length + tiny.written.length + blank.written.length, 0);
});

test('the note never lands in another chat', async () => {
  const other = harness();
  assert.deepEqual(await other.service.summarize({ sessionName: 'chat-2', entries: realCall }), { added: false, reason: 'session-changed' });

  // The user switches chats while the model is still writing.
  let active = 'chat-1';
  const switched = harness({
    session: () => active,
    answer: async () => {
      active = 'chat-2';
      return '**Summary**\n- x';
    },
  });
  assert.deepEqual(await switched.service.summarize({ sessionName: 'chat-1', entries: realCall }), { added: false, reason: 'session-changed' });
  assert.equal(other.written.length + switched.written.length, 0);
});

test('model errors and timeouts come back as a quiet failure', async () => {
  const failing = harness({ answer: async () => { throw new Error('rate limited'); } });
  assert.deepEqual(await failing.service.summarize({ sessionName: 'chat-1', entries: realCall }), {
    added: false, reason: 'failed', error: 'rate limited',
  });

  const slow = harness({ timeoutMs: 10, answer: () => new Promise<string>(() => {}) });
  const result = await slow.service.summarize({ sessionName: 'chat-1', entries: realCall });
  assert.equal(result.added, false);
  assert.equal(!result.added && result.reason, 'failed');
  assert.equal(slow.written.length, 0);
});

test('a rejected history write is reported, not thrown', async () => {
  const full = harness({ appendExternalTurn: () => ({ status: 'rejected', reason: 'queue-full' }) });
  const result = await full.service.summarize({ sessionName: 'chat-1', entries: realCall });
  assert.equal(result.added, false);
  assert.equal(!result.added && result.reason, 'failed');
});

test('voice:summarize-call input is validated and bounded', () => {
  const parsed = parseCallSummaryInput({ sessionName: 'chat-1', entries: [{ role: 'tool', text: '' }, ...realCall], durationSeconds: 12 });
  assert.equal(parsed.entries.length, 3);
  assert.equal(parsed.durationSeconds, 12);
  assert.equal(parseCallSummaryInput({ sessionName: 'c', entries: [] }).durationSeconds, undefined);

  const bad: unknown[] = [
    null,
    { sessionName: '', entries: [] },
    { sessionName: 'x'.repeat(300), entries: [] },
    { sessionName: 'c', entries: 'nope' },
    { sessionName: 'c', entries: [{ role: 'system', text: 'x' }] },
    { sessionName: 'c', entries: [{ role: 'user', text: 'x'.repeat(4001) }] },
    { sessionName: 'c', entries: Array.from({ length: 401 }, () => ({ role: 'user', text: 'x' })) },
    { sessionName: 'c', entries: Array.from({ length: 150 }, () => ({ role: 'user', text: 'x'.repeat(3000) })) },
    { sessionName: 'c', entries: [], durationSeconds: -1 },
    { sessionName: 'c', entries: [], durationSeconds: Number.NaN },
  ];
  for (const input of bad) assert.throws(() => parseCallSummaryInput(input), undefined, JSON.stringify(input));
});
