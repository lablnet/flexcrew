import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceleratorKeyCaps, captureAccelerator, type AcceleratorKeyEvent } from '../src/renderer/src/lib/shortcuts/accelerator.js';
import { parsePushToTalkCombo } from '../src/renderer/src/lib/voice/pushToTalk.js';
import {
  describeVoiceStatus,
  dictationLanguageOptions,
  voicePresetGroups,
} from '../src/renderer/src/lib/voice/voiceSettingsView.js';
import { isElectronAccelerator } from '@flexcrew/core/services/settings/preferences.js';

const key = (code: string, mods: Partial<AcceleratorKeyEvent> = {}): AcceleratorKeyEvent => ({
  code,
  key: '',
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...mods,
});

test('captureAccelerator records modifier + key as a valid accelerator', () => {
  const mac = captureAccelerator(key('Space', { altKey: true }), { isMac: true, requireModifier: true });
  assert.deepEqual(mac, { kind: 'accelerator', value: 'Alt+Space' });

  const pc = captureAccelerator(key('KeyK', { ctrlKey: true, shiftKey: true }), { isMac: false, requireModifier: false });
  assert.deepEqual(pc, { kind: 'accelerator', value: 'Control+Shift+K' });

  const cmd = captureAccelerator(key('Digit1', { metaKey: true }), { isMac: true, requireModifier: true });
  assert.deepEqual(cmd, { kind: 'accelerator', value: 'Command+1' });
});

test('captureAccelerator output is accepted by the settings schema and the Push-to-Talk parser', () => {
  for (const [event, isMac] of [
    [key('Space', { altKey: true }), true],
    [key('KeyJ', { ctrlKey: true, shiftKey: true }), false],
    [key('F5', { metaKey: true }), true],
    [key('Backquote', { altKey: true }), false],
  ] as const) {
    const result = captureAccelerator(event, { isMac, requireModifier: true });
    assert.equal(result.kind, 'accelerator');
    if (result.kind !== 'accelerator') continue;
    assert.ok(isElectronAccelerator(result.value, { requireModifier: true }), result.value);
    assert.ok(parsePushToTalkCombo(result.value, isMac), result.value);
  }
});

test('captureAccelerator waits on bare modifiers, cancels on Escape and rejects unusable keys', () => {
  const opts = { isMac: true, requireModifier: true };
  assert.equal(captureAccelerator(key('AltLeft', { altKey: true }), opts).kind, 'pending');
  assert.equal(captureAccelerator(key('Escape'), opts).kind, 'cancel');
  assert.equal(captureAccelerator(key('KeyA'), opts).kind, 'invalid');
  assert.equal(captureAccelerator(key('KeyA', { shiftKey: true }), opts).kind, 'invalid');
  assert.equal(captureAccelerator(key('ArrowUp', { altKey: true }), opts).kind, 'invalid');
  assert.equal(captureAccelerator(key('KeyA'), { isMac: true, requireModifier: false }).kind, 'accelerator');
});

test('acceleratorKeyCaps shows platform-friendly key names', () => {
  assert.deepEqual(acceleratorKeyCaps('CommandOrControl+Shift+Space', true), ['⌘', '⇧', 'Space']);
  assert.deepEqual(acceleratorKeyCaps('CommandOrControl+Shift+Space', false), ['Ctrl', 'Shift', 'Space']);
  assert.deepEqual(acceleratorKeyCaps('Alt+k', true), ['⌥', 'K']);
  assert.deepEqual(acceleratorKeyCaps('', true), []);
});

test('describeVoiceStatus explains readiness in plain language', () => {
  const rows = describeVoiceStatus(
    {
      activeModel: 'anthropic:claude-sonnet',
      activeMode: 'chat',
      callSupportedInMode: true,
      dictationBackend: 'none',
      ttsBackend: 'system',
      defaultCallResolution: { engine: 'cascade' } as never,
      configuredRealtimeProviders: [],
    },
    { microphone: 'not-determined', camera: 'granted', screen: 'granted' }
  );
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(byId.microphone!.tone, 'warn');
  assert.equal(byId.dictation!.tone, 'warn');
  assert.match(byId.dictation!.value, /Not set up/);
  assert.match(byId.tts!.value, /built-in voice/);
  assert.match(byId.call!.value, /answers out loud/);
  assert.equal(describeVoiceStatus(null, null).length, 1);
});

test('dictation language list keeps a saved custom tag and presets are grouped without provider suffixes', () => {
  assert.ok(dictationLanguageOptions('en-US').some((o) => o.value === 'en-US'));
  assert.ok(dictationLanguageOptions('sw-KE').some((o) => o.value === 'sw-KE'));
  const groups = voicePresetGroups();
  assert.deepEqual(groups.map((g) => g.group), ['Offline voice (free)', 'OpenAI', 'Gemini live voice']);
  for (const g of groups) {
    assert.ok(g.options.length > 0);
    for (const o of g.options) assert.doesNotMatch(o.label, /OpenAI|Gemini|Kokoro|·/);
  }
});
