import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampCrewPosition, defaultCrewPosition, snapCrewToEdges } from '../src/main/crews/crewBounds.js';
import { isAllowedDisplayCaptureOrigin } from '../src/main/voice/displayCapturePolicy.js';
import { configureLocalSpeechPaths, getLocalSttStatus } from '../src/main/voice/localSttService.js';
import { decodeWavToMono16k, encodeFloat32ToWav } from '../src/main/voice/wavCodec.js';
import { AdaptiveVad } from '../src/renderer/src/lib/voice/vadDetector.js';
import {
  base64ToFloat32Pcm,
  computeRmsLevel,
  downsampleTo16k,
  encodeWavBase64,
  int16ToBase64,
} from '../src/renderer/src/lib/voice/pcmAudio.js';
import { computeLumaDelta, extractLumaSignature } from '../src/renderer/src/lib/voice/frameSampler.js';
import {
  matchesPushToTalkDown,
  matchesPushToTalkUp,
  parsePushToTalkCombo,
} from '../src/renderer/src/lib/voice/pushToTalk.js';

test('crew bounds clamp onto nearest active display after monitor unplug', () => {
  const size = { width: 280, height: 340 };
  const primary = { x: 0, y: 0, width: 1440, height: 900 };
  const second = { x: 1440, y: 0, width: 1920, height: 1080 };

  const rest = defaultCrewPosition(primary, size);
  assert.equal(rest.x, 1440 - 280 - 16);
  assert.equal(rest.y, 900 - 340 - 16);

  const onSecond = clampCrewPosition({ x: 2000, y: 200 }, size, [primary, second]);
  assert.equal(onSecond.x, 2000);
  assert.equal(onSecond.y, 200);

  const recovered = clampCrewPosition({ x: 2000, y: 200 }, size, [primary]);
  assert.equal(recovered.x, 1440 - 280);
  assert.equal(recovered.y, 200);
});

test('crew magnetic edge snapping snaps near margins and leaves center drags free', () => {
  const size = { width: 280, height: 340 };
  const primary = { x: 0, y: 0, width: 1440, height: 900 };

  // Within 24px of left & top margin -> snaps cleanly to (16, 16)
  const snappedTopLeft = snapCrewToEdges({ x: 30, y: 25 }, size, [primary], 24);
  assert.deepEqual(snappedTopLeft, { x: 16, y: 16 });

  // Center of display stays where the user placed it
  const mid = snapCrewToEdges({ x: 500, y: 300 }, size, [primary], 24);
  assert.deepEqual(mid, { x: 500, y: 300 });
});

test('display capture origin guard allows only top-level local app frames and blocks remote pages', () => {
  assert.equal(isAllowedDisplayCaptureOrigin('file:///Applications/FlexCrew.app/index.html', true), true);
  assert.equal(isAllowedDisplayCaptureOrigin('http://localhost:5173/', true), true);
  assert.equal(isAllowedDisplayCaptureOrigin('http://127.0.0.1:5173/', true), true);
  // Embedded subframes and remote DataHub sites must always be denied
  assert.equal(isAllowedDisplayCaptureOrigin('file:///index.html', false), false);
  assert.equal(isAllowedDisplayCaptureOrigin('https://evil.example.com/', true), false);
  assert.equal(isAllowedDisplayCaptureOrigin('https://app.github.com/', true), false);
  assert.equal(isAllowedDisplayCaptureOrigin('', true), false);
});

test('push-to-talk shortcut parser enforces modifiers and matches keydown/keyup cleanly', () => {
  // Bare key without modifier must be rejected so normal typing is never intercepted
  assert.equal(parsePushToTalkCombo('Space'), null);
  assert.equal(parsePushToTalkCombo(''), null);

  const combo = parsePushToTalkCombo('Alt+Space');
  assert.ok(combo);
  assert.equal(
    matchesPushToTalkDown(
      { code: 'Space', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false },
      combo
    ),
    true
  );
  // Repeat keydown should not retrigger start
  assert.equal(
    matchesPushToTalkDown(
      { code: 'Space', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, repeat: true },
      combo
    ),
    false
  );
  // Releasing either Space or Alt ends push-to-talk
  assert.equal(
    matchesPushToTalkUp(
      { code: 'AltLeft', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false },
      combo
    ),
    true
  );
});

test('local offline STT status reports structured diagnostics safely', () => {
  // Helper lookup is injected by Electron main (never cwd-relative); mirror the dev layout here.
  configureLocalSpeechPaths({ packaged: false, appPath: new URL('..', import.meta.url).pathname });
  const status = getLocalSttStatus();
  assert.equal(typeof status.available, 'boolean');
  assert.ok(
    ['onnx-whisper', 'macos-speech', 'windows-speech', 'linux-speech', 'whisper-cli', 'whisper-python', 'none'].includes(
      status.engine
    )
  );
  assert.ok(status.label.length > 0);
  // When the native helper has been built (pnpm --filter @flexcrew/desktop build:voice-helper), it must
  // be found. CI and fresh checkouts don't build it, so only the shape is checked there.
  const helper = new URL(`../../../native/voice-stt/bin/${process.platform}/flexcrew-stt${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url);
  if (existsSync(helper)) assert.equal(status.available, true);
});

test('AdaptiveVad debounces clicks, detects speech onset, and ends after silence hangover', () => {
  const vad = new AdaptiveVad({ onsetFrames: 3, silenceHangoverMs: 500, minSpeechLevel: 0.08 });
  assert.equal(vad.process(0.01, 0), 'none');
  assert.equal(vad.process(0.01, 50), 'none');
  assert.equal(vad.process(0.3, 100), 'none');
  assert.equal(vad.process(0.01, 150), 'none');
  assert.equal(vad.process(0.25, 200), 'none');
  assert.equal(vad.process(0.28, 250), 'none');
  assert.equal(vad.process(0.26, 300), 'speech-start');
  assert.equal(vad.isSpeaking, true);
  assert.equal(vad.process(0.01, 500), 'none');
  assert.equal(vad.isSpeaking, true);
  assert.equal(vad.process(0.01, 850), 'speech-end');
  assert.equal(vad.isSpeaking, false);
});

test('PCM/WAV audio encoding round-trips cleanly with valid RIFF/WAVE header', () => {
  const samples = new Float32Array(4800);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
  }
  assert.ok(computeRmsLevel(samples) > 0.5);

  const pcm16 = downsampleTo16k(samples, 48000);
  assert.equal(pcm16.length, 1600);

  const rawB64 = int16ToBase64(pcm16);
  const decoded = base64ToFloat32Pcm(rawB64);
  assert.equal(decoded.length, pcm16.length);
  assert.ok(Math.abs(decoded[100]! - pcm16[100]! / 32768) < 0.001);

  const wavB64 = encodeWavBase64(pcm16, 16000);
  const wavBytes = Buffer.from(wavB64, 'base64');
  assert.equal(wavBytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wavBytes.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wavBytes.readUInt32LE(24), 16000);
  assert.equal(wavBytes.readUInt32LE(40), pcm16.byteLength);
  assert.equal(wavBytes.byteLength, 44 + pcm16.byteLength);
});

test('frameSampler luma delta deduplicates identical frames and detects screen changes', () => {
  const darkRgba = new Uint8ClampedArray([10, 10, 10, 255, 10, 10, 10, 255]);
  const brightRgba = new Uint8ClampedArray([240, 240, 240, 255, 240, 240, 240, 255]);

  const sig1 = extractLumaSignature(darkRgba);
  const sig2 = extractLumaSignature(darkRgba);
  const sig3 = extractLumaSignature(brightRgba);

  assert.equal(computeLumaDelta(null, sig1), 1);
  assert.equal(computeLumaDelta(sig1, sig2), 0);
  assert.ok(computeLumaDelta(sig1, sig3) > 0.85);
});

test('wavCodec encodes 24kHz Float32 speech and resamples WAV back to 16kHz mono for Whisper', () => {
  const input24k = new Float32Array(2400);
  for (let i = 0; i < input24k.length; i++) {
    input24k[i] = Math.sin((2 * Math.PI * 300 * i) / 24000) * 0.4;
  }
  const wav = encodeFloat32ToWav(input24k, 24000);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(24), 24000);

  const decoded = decodeWavToMono16k(wav);
  assert.equal(decoded.sampleRate, 16000);
  assert.equal(decoded.samples.length, 1600);
  assert.ok(Math.max(...decoded.samples.map(Math.abs)) > 0.3);
});
