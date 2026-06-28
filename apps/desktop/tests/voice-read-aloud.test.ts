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
