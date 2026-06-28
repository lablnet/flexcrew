import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CascadeEngine, type CascadeApi } from '../src/renderer/src/lib/voice/engines/cascade.js';

/** Host stub: records turns sent by the call; streaming events are never needed for this check. */
function fakeApi() {
  const turns: string[] = [];
  const api = {
    sendVoiceCascadeTurn: async ({ text }: { text: string }) => {
      turns.push(text);
    },
  } as unknown as CascadeApi;
  return { api, turns };
}

const media = { hasScreenShare: () => false, hasCamera: () => false, captureSnapshot: () => null } as never;
const resolution = { engine: 'cascade', supportsVision: false } as never;

test('a Cascade reply counts as running until it is interrupted or the call is disposed', async () => {
  const { api, turns } = fakeApi();
  const engine = new CascadeEngine(resolution, api, media, () => 'chat-1', () => false, null);
  assert.equal(engine.hasActiveReply(), false, 'nothing running before the user says anything');

  engine.sendText('Summarise the readme');
  await Promise.resolve();
  assert.deepEqual(turns, ['Summarise the readme']);
  assert.equal(engine.hasActiveReply(), true, 'hanging up now must stop the agent turn');

  engine.interrupt();
  assert.equal(engine.hasActiveReply(), false, 'interrupt already stopped it');

  engine.sendText('Try again');
  await Promise.resolve();
  assert.equal(engine.hasActiveReply(), true);
  engine.dispose();
  assert.equal(engine.hasActiveReply(), false, 'a disposed engine never reports a running reply');
});
