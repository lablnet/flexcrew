import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VadSegmenter } from '../src/renderer/src/lib/voice/vadSegmenter.js';
import { alwaysAllowLabel, canAlwaysAllow } from '../src/renderer/src/lib/approvals.js';
import { createLevelStore, normalizeLevel } from '../src/renderer/src/lib/voice/levelStore.js';
import { createPatchThrottle, type ThrottleClock } from '../src/renderer/src/lib/voice/trailingThrottle.js';
import { insertAtCaret, readSelection } from '../src/renderer/src/lib/voice/caretInsertion.js';
import {
  createPushToTalkRegistry,
  parsePushToTalkCombo,
  type PushToTalkClient,
  type PushToTalkEventTarget,
} from '../src/renderer/src/lib/voice/pushToTalk.js';
import { FrameRateLimiter } from '../src/renderer/src/lib/voice/frameRateLimiter.js';
import { applyTranscriptUpdate, latestCaption } from '../src/renderer/src/lib/voice/callTranscript.js';

const chunk = (marker: number, length = 4) => new Int16Array(length).fill(marker);

test('VadSegmenter keeps a bounded pre-roll ring buffer while silent', () => {
  const seg = new VadSegmenter({ preRollChunks: 3, vad: { silenceHangoverMs: 100 } });
  for (let i = 0; i < 10; i++) seg.process(chunk(i), 0, i * 10);
  assert.equal(seg.preRollLength, 3, 'ring buffer must shift once over capacity');
  assert.equal(seg.hasSpeech, false);
});

test('VadSegmenter emits pre-roll + speech as one segment on speech-end, in order', () => {
  const seg = new VadSegmenter({ preRollChunks: 2, vad: { silenceHangoverMs: 100, onsetFrames: 2 } });
  seg.process(chunk(1), 0, 0);
  seg.process(chunk(2), 0, 10);
  // First loud frame is still pre-roll (onset debounce), second starts speech.
  assert.equal(seg.process(chunk(3), 0.6, 20).transition, 'none');
  const start = seg.process(chunk(4), 0.6, 30);
  assert.equal(start.transition, 'speech-start');
  assert.equal(start.segment, null);
  seg.process(chunk(5), 0.6, 40);
  let end = seg.process(chunk(6), 0, 90);
  assert.equal(end.transition, 'none');
  end = seg.process(chunk(7), 0, 160);
  assert.equal(end.transition, 'speech-end');
  // Pre-roll held [2, 3] (capacity 2), then speech 4..7.
  assert.deepEqual(Array.from(new Set(end.segment!)), [2, 3, 4, 5, 6, 7]);
  assert.equal(end.segment!.length, 6 * 4);
  assert.equal(seg.hasSpeech, false);
  assert.equal(seg.preRollLength, 0);
});

test('VadSegmenter.flush returns buffered speech once and resets', () => {
  const seg = new VadSegmenter({ preRollChunks: 1, vad: { onsetFrames: 1 } });
  assert.equal(seg.flush(), null);
  seg.process(chunk(9), 0, 0);
  seg.process(chunk(8), 0.7, 10);
  seg.process(chunk(7), 0.7, 20);
  const flushed = seg.flush();
  assert.deepEqual(Array.from(new Set(flushed!)), [9, 8, 7]);
  assert.equal(seg.isSpeaking, false);
  assert.equal(seg.flush(), null);
  assert.throws(() => new VadSegmenter({ preRollChunks: -1 }), RangeError);
});

test('canAlwaysAllow refuses persistent approval for network, connector and outside-path access', () => {
  for (const type of ['skill_network', 'integration_action', 'filesystem_access']) assert.equal(canAlwaysAllow(type), false);
  for (const type of ['shell', 'file_write', 'desktop_control', 'agent_handoff']) assert.equal(canAlwaysAllow(type), true);
  assert.equal(alwaysAllowLabel('desktop_control'), 'Always allow app');
  assert.equal(alwaysAllowLabel('shell'), 'Always allow');
});

test('level store notifies only on perceptible change and clamps values', () => {
  const store = createLevelStore();
  let notified = 0;
  const unsubscribe = store.subscribe(() => notified++);
  const first = store.getSnapshot();
  store.setInput(0.5);
  store.setInput(0.501); // quantized to the same value
  assert.equal(notified, 1);
  assert.notEqual(store.getSnapshot(), first);
  store.setOutput(7);
  assert.deepEqual(store.getSnapshot(), { input: 0.5, output: 1 });
  store.reset();
  assert.deepEqual(store.getSnapshot(), { input: 0, output: 0 });
  unsubscribe();
  store.setInput(0.3);
  assert.equal(notified, 3);
  assert.equal(normalizeLevel(Number.NaN), 0);
  assert.equal(normalizeLevel(-1), 0);
});

function fakeClock() {
  let now = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  let nextId = 1;
  const clock: ThrottleClock = {
    now: () => now,
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout: (id) => {
      timers.delete(id as number);
    },
  };
  const advance = (ms: number) => {
    now += ms;
    for (const [id, timer] of [...timers]) {
      if (timer.at <= now) {
        timers.delete(id);
        timer.fn();
      }
    }
  };
  return { clock, advance, pending: () => timers.size };
}

test('patch throttle sends leading, merges bursts and always delivers the trailing value', () => {
  const { clock, advance, pending } = fakeClock();
  const sent: Array<Record<string, unknown>> = [];
  const throttle = createPatchThrottle<Record<string, unknown>>(100, (p) => sent.push(p), clock);

  throttle.push({ inputLevel: 0.1, callPhase: 'listening' });
  assert.equal(sent.length, 1, 'leading send is immediate');
  advance(10);
  throttle.push({ inputLevel: 0.2 });
  throttle.push({ inputLevel: 0.3, callPhase: 'speaking' });
  throttle.push({ outputLevel: 0.9 });
  assert.equal(sent.length, 1, 'burst is held inside the interval');
  advance(90);
  assert.equal(sent.length, 2, 'trailing send fires at the interval');
  assert.deepEqual(sent[1], { inputLevel: 0.3, callPhase: 'speaking', outputLevel: 0.9 });

  throttle.push({ inputLevel: 0.4 });
  throttle.cancel();
  advance(200);
  assert.equal(sent.length, 2, 'cancel drops the pending trailing send');
  assert.equal(pending(), 0);

  throttle.flush({ callActive: false });
  assert.deepEqual(sent[2], { callActive: false });
  assert.throws(() => createPatchThrottle(0, () => {}), RangeError);
});

test('insertAtCaret inserts at the caret, replaces selections and spaces words', () => {
  assert.deepEqual(insertAtCaret('', ' hello ', null), { next: 'hello', caret: 5 });
  assert.deepEqual(insertAtCaret('hi there', 'big', { start: 2, end: 2 }), { next: 'hi big there', caret: 6 });
  assert.deepEqual(insertAtCaret('hi there', 'you', { start: 3, end: 8 }), { next: 'hi you', caret: 6 });
  assert.deepEqual(insertAtCaret('end', 'more', null), { next: 'end more', caret: 8 });
  assert.deepEqual(insertAtCaret('abc', '  ', { start: 1, end: 1 }), { next: 'abc', caret: 1 });
  // Out-of-range selections are clamped rather than corrupting the text.
  assert.deepEqual(insertAtCaret('ab', 'x', { start: 99, end: -3 }), { next: 'ab x', caret: 4 });
  assert.equal(readSelection({ value: 'stale', selectionStart: 1, selectionEnd: 1 }, 'fresh'), null);
  assert.deepEqual(readSelection({ value: 'v', selectionStart: 1, selectionEnd: null }, 'v'), { start: 1, end: 1 });
});

function fakeTarget() {
  const listeners = new Map<string, Set<(event: Event) => void>>();
  const target: PushToTalkEventTarget = {
    addEventListener: (type, l) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(l);
    },
    removeEventListener: (type, l) => listeners.get(type)?.delete(l),
  };
  const fire = (type: string, init: Partial<KeyboardEvent> = {}) => {
    let prevented = false;
    const event = { code: 'Space', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false, preventDefault: () => { prevented = true; }, ...init };
    for (const l of listeners.get(type) ?? []) l(event as unknown as Event);
    return prevented;
  };
  const count = () => [...listeners.values()].reduce((n, set) => n + set.size, 0);
  return { target, fire, count };
}

function client(log: string[], name: string, opts: { focused?: boolean; canStart?: boolean } = {}): PushToTalkClient {
  return {
    combo: parsePushToTalkCombo('Alt+Space', false)!,
    canStart: () => opts.canStart ?? true,
    hasFocus: () => opts.focused ?? false,
    onStart: () => log.push(`${name}:start`),
    onStop: () => log.push(`${name}:stop`),
  };
}

test('push-to-talk registry uses one listener set and routes to the focused composer', () => {
  const { target, fire, count } = fakeTarget();
  const registry = createPushToTalkRegistry(target);
  const log: string[] = [];
  const offA = registry.register(client(log, 'a', { focused: true }));
  const offB = registry.register(client(log, 'b'));
  assert.equal(count(), 3, 'keydown, keyup and blur listeners exist once');

  assert.equal(fire('keydown'), true);
  assert.equal(fire('keydown', { repeat: true }), true, 'auto-repeat of the held key is swallowed');
  fire('keyup');
  assert.deepEqual(log, ['a:start', 'a:stop']);

  offA();
  fire('keydown');
  fire('keyup', { code: 'AltLeft' });
  assert.deepEqual(log.slice(2), ['b:start', 'b:stop'], 'falls back to the latest visible composer');

  offB();
  assert.equal(count(), 0, 'listeners detach when no composer is registered');
});

test('push-to-talk registry stops a held composer that unregisters or loses window focus', () => {
  const { target, fire } = fakeTarget();
  const registry = createPushToTalkRegistry(target);
  const log: string[] = [];
  const off = registry.register(client(log, 'a'));
  registry.register(client(log, 'hidden', { canStart: false }));
  fire('keydown');
  off(); // e.g. composer became disabled while the key was held
  assert.deepEqual(log, ['a:start', 'a:stop']);
  fire('keyup');
  assert.deepEqual(log, ['a:start', 'a:stop'], 'no double stop');

  const log2: string[] = [];
  registry.register(client(log2, 'c'));
  fire('keydown');
  fire('blur');
  assert.deepEqual(log2, ['c:start', 'c:stop']);
  assert.equal(fire('keydown', { altKey: false }), false, 'non-matching keys pass through');
});

test('push-to-talk parser understands Electron accelerators', () => {
  assert.deepEqual(parsePushToTalkCombo('CommandOrControl+Shift+Space', true), { alt: false, ctrl: false, meta: true, shift: true, code: 'Space' });
  assert.deepEqual(parsePushToTalkCombo('CmdOrCtrl+K', false), { alt: false, ctrl: true, meta: false, shift: false, code: 'KeyK' });
  assert.equal(parsePushToTalkCombo('Super+Space', false)?.meta, true);
  assert.equal(parsePushToTalkCombo('AltGr+Space', false)?.alt, true);
  assert.equal(parsePushToTalkCombo('Space', false), null, 'a modifier is required');
});

test('frame rate limiter caps live frames per sliding window', () => {
  const limiter = new FrameRateLimiter(2, 1000);
  assert.equal(limiter.tryAcquire(0), true);
  assert.equal(limiter.tryAcquire(100), true);
  assert.equal(limiter.tryAcquire(200), false);
  assert.equal(limiter.tryAcquire(1000), true, 'oldest send left the window');
  assert.throws(() => new FrameRateLimiter(0), RangeError);
});

test('call transcript merges open entries and skips tool notices for captions', () => {
  let id = 0;
  const make = () => `id${++id}`;
  let t = applyTranscriptUpdate([], { role: 'assistant', text: 'Hel', final: false, appendDelta: true }, make, 'T');
  t = applyTranscriptUpdate(t, { role: 'assistant', text: 'lo', final: false, appendDelta: true }, make, 'T');
  assert.equal(t.length, 1);
  assert.equal(t[0]!.text, 'Hello');
  t = applyTranscriptUpdate(t, { role: 'assistant', text: 'Hello there', final: true }, make, 'T');
  t = applyTranscriptUpdate(t, { role: 'tool', text: 'Running task', final: true }, make, 'T');
  assert.equal(t.length, 2);
  assert.equal(latestCaption(t)?.text, 'Hello there');
  assert.equal(applyTranscriptUpdate(t, { role: 'user', text: '  ', final: false }, make, 'T'), t);
});

test('VadSegmenter drops segments with too little voice (clicks, taps) but keeps real speech', () => {
  const seg = new VadSegmenter({ preRollChunks: 0, minVoicedSamples: 12, vad: { silenceHangoverMs: 50, onsetFrames: 1 } });
  // A single loud 4-sample click, then silence: 4 voiced samples < 12, so nothing is emitted.
  assert.equal(seg.process(chunk(1), 0.8, 0).transition, 'speech-start');
  const clickEnd = seg.process(chunk(0), 0, 100);
  assert.equal(clickEnd.transition, 'speech-end');
  assert.equal(clickEnd.segment, null);
  assert.equal(seg.hasSpeech, false);

  // Sustained speech: 4 loud chunks = 16 voiced samples >= 12, so the segment is emitted.
  seg.process(chunk(2), 0.8, 200);
  seg.process(chunk(3), 0.8, 210);
  seg.process(chunk(4), 0.8, 220);
  seg.process(chunk(5), 0.8, 230);
  const speechEnd = seg.process(chunk(0), 0, 330);
  assert.equal(speechEnd.transition, 'speech-end');
  assert.ok(speechEnd.segment && speechEnd.segment.length > 0);

  // flush() applies the same rule.
  seg.process(chunk(6), 0.8, 400);
  assert.equal(seg.flush(), null);
});

test('EchoGuard treats FlexCrew’s own voice at the mic as echo, but lets a real interruption through', async () => {
  const { EchoGuard } = await import('../src/renderer/src/lib/voice/echoGuard.js');
  const guard = new EchoGuard<number>({ confirmMs: 100, tailMs: 500 });
  assert.equal(guard.isActive(0), false);

  // FlexCrew speaks at 0.7; the speaker bleeds into the mic at ~0.3 for a whole sentence.
  let t = 0;
  for (; t < 2000; t += 40) {
    guard.noteOutput(0.7, t);
    assert.equal(guard.assess(t, 0.3, 0.7, 40, t).kind, 'echo');
  }
  // The user talks over it, clearly louder than the echo, for long enough.
  const verdicts = [] as string[];
  let buffered = 0;
  for (let i = 0; i < 4; i++, t += 40) {
    guard.noteOutput(0.7, t);
    const v = guard.assess(t, 0.7, 0.7, 40, t);
    verdicts.push(v.kind);
    if (v.kind === 'barge-in') buffered = v.buffered.length;
  }
  // Two confirming chunks (80 ms < 100 ms), then the third confirms the interruption.
  assert.deepEqual(verdicts.slice(0, 3), ['confirming', 'confirming', 'barge-in']);
  assert.ok(buffered >= 2, 'chunks heard while confirming are handed back');
});

test('EchoGuard ignores short loud blips and stays on briefly after FlexCrew stops', async () => {
  const { EchoGuard } = await import('../src/renderer/src/lib/voice/echoGuard.js');
  const guard = new EchoGuard<number>({ confirmMs: 200, tailMs: 500, gapToleranceMs: 50 });
  guard.noteOutput(0.6, 0);
  // One loud 40 ms blip (a laugh from the speaker), then quiet: never an interruption.
  assert.equal(guard.assess(0, 0.9, 0.6, 40, 0).kind, 'confirming');
  assert.equal(guard.assess(0, 0.1, 0.6, 40, 200).kind, 'echo');
  assert.equal(guard.assess(0, 0.9, 0.6, 40, 240).kind, 'confirming');
  // Tail: still guarding 300 ms after the last audible output, off after 500 ms.
  assert.equal(guard.isActive(300), true);
  assert.equal(guard.isActive(600), false);
  // The threshold is capped so a loud speaker never forces the user to shout.
  guard.noteOutput(1, 1000);
  assert.ok(guard.threshold(1, 1000) <= 0.6);
  assert.ok(guard.threshold(0, 5000) >= 0.12);
});

test('SpokenEchoFilter drops transcripts that repeat FlexCrew but keeps short and new replies', async () => {
  const { SpokenEchoFilter } = await import('../src/renderer/src/lib/voice/echoGuard.js');
  const filter = new SpokenEchoFilter({ windowMs: 10_000 });
  filter.remember('Sure! I can help you summarise the readme file in your project.', 0);
  assert.equal(filter.isEcho('I can help you summarise the readme file', 1000), true);
  assert.equal(filter.isEcho("I can't help you, can you?", 1000), false);
  assert.equal(filter.isEcho('Yes please', 1000), false, 'short replies always get through');
  assert.equal(filter.isEcho('Open the package json and fix the build', 1000), false);
  // Forgotten after the window.
  assert.equal(filter.isEcho('I can help you summarise the readme file', 20_000), false);
});

test('cascadeMicGate pauses the mic while FlexCrew speaks unless interrupting by talking is on', async () => {
  const { cascadeMicGate } = await import('../src/renderer/src/lib/voice/echoGuard.js');
  // FlexCrew silent: always listen.
  assert.equal(cascadeMicGate({ assistantAudible: false, userTurnOpen: false, interruptBySpeaking: false }), 'listen');
  assert.equal(cascadeMicGate({ assistantAudible: false, userTurnOpen: false, interruptBySpeaking: true }), 'listen');
  // FlexCrew speaking: default pauses the mic; the setting switches to the echo guard.
  assert.equal(cascadeMicGate({ assistantAudible: true, userTurnOpen: false, interruptBySpeaking: false }), 'paused');
  assert.equal(cascadeMicGate({ assistantAudible: true, userTurnOpen: false, interruptBySpeaking: true }), 'guard');
  // The user's own sentence is never cut off.
  assert.equal(cascadeMicGate({ assistantAudible: true, userTurnOpen: true, interruptBySpeaking: false }), 'listen');
});

test('EchoGuard.clearAudible ends the guard immediately after an Interrupt', async () => {
  const { EchoGuard } = await import('../src/renderer/src/lib/voice/echoGuard.js');
  const guard = new EchoGuard<number>({ tailMs: 700 });
  guard.noteOutput(0.7, 1000);
  assert.equal(guard.isActive(1100), true);
  guard.clearAudible();
  assert.equal(guard.isActive(1100), false);
});
