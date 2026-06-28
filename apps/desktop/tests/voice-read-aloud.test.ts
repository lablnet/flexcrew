import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ReadAloudPlayer, speakableSentences, type ReadAloudDeps } from '../src/renderer/src/lib/voice/readAloud.js';

/** Fake playback: "plays" each clip until the test calls end(). */
function fakePlayback(onState: (playing: boolean) => void) {
  const state = { playing: false, clips: 0 };
  const playback = {
    get isPlaying() {
      return state.playing;
    },
    async enqueueEncoded() {
      state.clips++;
      state.playing = true;
      onState(true);
    },
    flush() {
      state.playing = false;
    },
    end() {
      state.playing = false;
      onState(false);
    },
  };
  return { playback, state };
}

function setup(synthesize: ReadAloudDeps['synthesize']) {
  let fake!: ReturnType<typeof fakePlayback>;
  const player = new ReadAloudPlayer({
    synthesize,
    createPlayback: (onState) => {
      fake = fakePlayback(onState);
      return fake.playback as never;
    },
    speechSynthesis: null,
  });
  return { player, fake: () => fake };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

test('speakableSentences strips markdown and splits sentences', () => {
  const out = speakableSentences('**Hello** there. Here is `code` and a [link](https://x.dev). Done!');
  assert.ok(out.length >= 2);
  assert.ok(out.every((s) => !s.includes('**') && !s.includes('](')));
  assert.deepEqual(speakableSentences('   '), []);
});

test('ReadAloudPlayer plays a message, reports playing, then returns to idle when audio ends', async () => {
  const spoken: string[] = [];
  const { player, fake } = setup(async (text) => {
    spoken.push(text);
    return { backend: 'openai', audioBase64: 'AAAA', mimeType: 'audio/mpeg', text };
  });
  player.toggle('m1', 'This is the first full sentence of the reply. And here is the second full sentence.');
  assert.equal(player.getSnapshot().activeKey, 'm1');
  assert.equal(player.getSnapshot().status, 'loading');
  await tick();
  await tick();
  assert.equal(player.getSnapshot().status, 'playing');
  assert.deepEqual(spoken, ['This is the first full sentence of the reply.', 'And here is the second full sentence.'], 'each sentence is synthesized in order');
  fake().playback.end();
  assert.equal(player.getSnapshot().status, 'idle');
  assert.equal(player.getSnapshot().activeKey, null);
});

test('ReadAloudPlayer toggles off, and starting another message stops the first', async () => {
  const { player } = setup(async (text) => ({ backend: 'openai', audioBase64: 'AAAA', text }));
  player.toggle('m1', 'Hello there.');
  player.toggle('m1', 'Hello there.');
  assert.equal(player.getSnapshot().activeKey, null);
  player.toggle('m1', 'Hello there.');
  player.toggle('m2', 'Another reply.');
  assert.equal(player.getSnapshot().activeKey, 'm2');
});

test('ReadAloudPlayer reports a failure on the message it happened on', async () => {
  const { player } = setup(async () => {
    throw new Error('The selected text-to-speech service is not configured.');
  });
  player.toggle('m1', 'Hello there.');
  await tick();
  await tick();
  const snap = player.getSnapshot();
  assert.equal(snap.activeKey, null);
  assert.equal(snap.status, 'idle');
  assert.equal(snap.error?.key, 'm1');
  assert.match(snap.error!.message, /not configured/);
  // Playing again clears the old error.
  player.toggle('m1', 'Hello there.');
  assert.equal(player.getSnapshot().error, null);
});

/** Fake playback that reports a schedule: each clip starts `gapMs` after the previous one. */
function scheduledPlayback(onState: (playing: boolean) => void, gapMs: number) {
  let clips = 0;
  let playing = false;
  return {
    get isPlaying() {
      return playing;
    },
    async enqueueEncoded() {
      const startInMs = clips++ * gapMs;
      playing = true;
      onState(true);
      return { startInMs, durationMs: gapMs };
    },
    flush() {
      playing = false;
    },
    end() {
      playing = false;
      onState(false);
    },
  };
}

/** Manual timers so tests decide when scheduled highlight changes fire. */
function manualTimers() {
  const pending = new Map<number, { cb: () => void; ms: number }>();
  let next = 1;
  return {
    setTimer: (cb: () => void, ms: number) => {
      pending.set(next, { cb, ms });
      return next++;
    },
    clearTimer: (handle: unknown) => {
      pending.delete(handle as number);
    },
    pending,
    runAll() {
      const due = [...pending.entries()].sort((a, b) => a[1].ms - b[1].ms);
      pending.clear();
      for (const [, t] of due) t.cb();
    },
  };
}

const TWO_SENTENCES = 'This is the first full sentence of the reply. And here is the second full sentence.';

test('ReadAloudPlayer exposes sentences and advances sentenceIndex when each sentence is heard', async () => {
  const timers = manualTimers();
  let playback!: ReturnType<typeof scheduledPlayback>;
  const player = new ReadAloudPlayer({
    synthesize: async (text) => ({ backend: 'openai', audioBase64: 'AAAA', text }),
    createPlayback: (onState) => (playback = scheduledPlayback(onState, 500)) as never,
    speechSynthesis: null,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  player.toggle('m1', TWO_SENTENCES);
  const loading = player.getSnapshot();
  assert.equal(loading.sentenceIndex, null);
  assert.deepEqual([...loading.sentences], ['This is the first full sentence of the reply.', 'And here is the second full sentence.']);
  assert.equal(player.getSnapshot(), loading, 'snapshot is stable between changes');
  await tick();
  await tick();
  assert.equal(player.getSnapshot().sentenceIndex, 0, 'the first sentence starts immediately');
  assert.equal(timers.pending.size, 1, 'the second sentence waits for its scheduled start');
  assert.equal([...timers.pending.values()][0]!.ms, 500);
  timers.runAll();
  assert.equal(player.getSnapshot().sentenceIndex, 1);
  playback.end();
  const idle = player.getSnapshot();
  assert.equal(idle.sentenceIndex, null);
  assert.equal(idle.sentences.length, 0);
});

test('ReadAloudPlayer clears the highlight and pending timers on stop', async () => {
  const timers = manualTimers();
  const player = new ReadAloudPlayer({
    synthesize: async (text) => ({ backend: 'openai', audioBase64: 'AAAA', text }),
    createPlayback: (onState) => scheduledPlayback(onState, 500) as never,
    speechSynthesis: null,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  player.toggle('m1', TWO_SENTENCES);
  await tick();
  await tick();
  assert.equal(timers.pending.size, 1);
  player.stop();
  assert.equal(timers.pending.size, 0, 'pending advances are cancelled');
  assert.equal(player.getSnapshot().sentenceIndex, null);
  assert.equal(player.getSnapshot().sentences.length, 0);
});

test('ReadAloudPlayer ignores sentence timing from a message that was replaced', async () => {
  const timers = manualTimers();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let first = true;
  const player = new ReadAloudPlayer({
    synthesize: async (text) => {
      if (first) {
        first = false;
        await gate; // the first message's synthesis finishes after the second message started
      }
      return { backend: 'openai', audioBase64: 'AAAA', text };
    },
    createPlayback: (onState) => scheduledPlayback(onState, 0) as never,
    speechSynthesis: null,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  player.toggle('m1', 'An old reply that is long enough to speak.');
  await tick();
  player.toggle('m2', TWO_SENTENCES);
  release();
  for (let i = 0; i < 6; i++) await tick();
  const snap = player.getSnapshot();
  assert.equal(snap.activeKey, 'm2');
  assert.equal(snap.sentences[0], 'This is the first full sentence of the reply.');
  assert.ok(snap.sentenceIndex === 0 || snap.sentenceIndex === 1, 'index refers to the new message');
});

test('ReadAloudPlayer clears the highlight when synthesis fails', async () => {
  const player = new ReadAloudPlayer({
    synthesize: async () => {
      throw new Error('boom');
    },
    createPlayback: (onState) => scheduledPlayback(onState, 0) as never,
    speechSynthesis: null,
  });
  player.toggle('m1', TWO_SENTENCES);
  await tick();
  await tick();
  assert.equal(player.getSnapshot().sentenceIndex, null);
  assert.equal(player.getSnapshot().sentences.length, 0);
  assert.equal(player.getSnapshot().error?.key, 'm1');
});

test('CascadeSpeechQueue reports sentence start times per turn and resets the index', async () => {
  const { CascadeSpeechQueue } = await import('../src/renderer/src/lib/voice/engines/cascadeTts.js');
  const events: Array<[number, string, number]> = [];
  const playback = scheduledPlayback(() => {}, 300);
  const queue = new CascadeSpeechQueue({
    synthesize: async (text) => ({ backend: 'openai', audioBase64: 'AAAA', text }),
    playback: playback as never,
    speechSynthesis: null,
    onSpeechStart: () => {},
    onLevel: () => {},
    onError: () => {},
    onSentenceStart: (index, sentence, startInMs) => events.push([index, sentence, startInMs]),
  });
  queue.beginTurn();
  queue.enqueue('One.');
  queue.enqueue('Two.');
  await queue.whenIdle();
  assert.deepEqual(events, [[0, 'One.', 0], [1, 'Two.', 300]]);
  queue.cancel();
  queue.beginTurn();
  queue.enqueue('Three.');
  await queue.whenIdle();
  assert.equal(events.at(-1)![0], 0, 'index restarts for a new turn');
});

test('CascadeSpeechQueue drops sentence-start events from cancelled speech and works without the callback', async () => {
  const { CascadeSpeechQueue } = await import('../src/renderer/src/lib/voice/engines/cascadeTts.js');
  const events: number[] = [];
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const queue = new CascadeSpeechQueue({
    synthesize: async (text) => {
      await gate;
      return { backend: 'openai', audioBase64: 'AAAA', text };
    },
    playback: scheduledPlayback(() => {}, 100) as never,
    speechSynthesis: null,
    onSpeechStart: () => {},
    onLevel: () => {},
    onError: () => {},
    onSentenceStart: (index) => events.push(index),
  });
  queue.enqueue('Interrupted sentence.');
  await tick();
  queue.cancel();
  release();
  await queue.whenIdle();
  assert.deepEqual(events, []);

  // Older callers (the Cascade call engine) don't pass onSentenceStart.
  const legacy = new CascadeSpeechQueue({
    synthesize: async (text) => ({ backend: 'openai', audioBase64: 'AAAA', text }),
    playback: scheduledPlayback(() => {}, 100) as never,
    speechSynthesis: null,
    onSpeechStart: () => {},
    onLevel: () => {},
    onError: () => {},
  });
  legacy.enqueue('Still fine.');
  await legacy.whenIdle();
});
