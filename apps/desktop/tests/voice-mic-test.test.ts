import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIC_TEST_IDLE, MIC_TEST_SOUND_LEVEL, micTestMessage } from '../src/renderer/src/lib/voice/micTest.js';

test('micTestMessage explains each step in plain language', () => {
  assert.match(micTestMessage(MIC_TEST_IDLE).text, /Press Test/);
  assert.match(micTestMessage({ ...MIC_TEST_IDLE, phase: 'listening' }).text, /say something/);
  const heard = micTestMessage({ ...MIC_TEST_IDLE, phase: 'heard', heard: 'Hello FlexCrew' });
  assert.equal(heard.tone, 'ok');
  assert.match(heard.text, /Hello FlexCrew/);
});

test('micTestMessage tells "no sound at all" apart from "sound but no words"', () => {
  const nothing = micTestMessage({ ...MIC_TEST_IDLE, phase: 'silent', peakLevel: 0.02 });
  assert.equal(nothing.tone, 'warn');
  assert.match(nothing.text, /right microphone/);
  const noWords = micTestMessage({ ...MIC_TEST_IDLE, phase: 'silent', peakLevel: MIC_TEST_SOUND_LEVEL + 0.1 });
  assert.match(noWords.text, /no words/);
  assert.match(micTestMessage({ ...MIC_TEST_IDLE, phase: 'error', error: 'Microphone blocked' }).text, /Microphone blocked/);
});
