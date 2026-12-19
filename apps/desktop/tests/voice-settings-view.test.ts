import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceleratorKeyCaps, captureAccelerator, type AcceleratorKeyEvent } from '../src/renderer/src/lib/shortcuts/accelerator.js';
import { parsePushToTalkCombo } from '../src/renderer/src/lib/voice/pushToTalk.js';
import {
  describeVoiceStatus,
  dictationLanguageOptions,
  optionDescription,
  optionLabel,
  voiceAvailability,
  voiceChoices,
  voicePresetGroups,
  speechKeyProblem,
  speechKeyStatus,
  whisperServerProblem,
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

test('voiceAvailability follows saved keys and offline downloads', () => {
  const avail = voiceAvailability(
    [{ id: 'anthropic', hasKey: true }, { id: 'google', hasKey: false }, { id: 'compatible', hasKey: false }],
    { localStt: { available: true } as never, localTts: { available: false } as never }
  );
  assert.deepEqual(avail, { openai: false, google: false, compatible: true, offlineStt: true, offlineTts: false });
  // Before the host reports offline status, offline options are not disabled.
  assert.equal(voiceAvailability([], null).offlineTts, true);
});

test('voiceChoices marks options needing a missing key and keeps usable ones clean', () => {
  const claudeOnly = voiceChoices({ openai: false, google: false, compatible: false, offlineStt: true, offlineTts: false });
  const reason = (list: Array<{ value: string; unavailableReason?: string }>, value: string) =>
    list.find((o) => o.value === value)?.unavailableReason;

  assert.match(reason(claudeOnly.callEngines, 'pinned')!, /OpenAI or Google/);
  assert.equal(reason(claudeOnly.callEngines, 'auto'), undefined);
  assert.equal(reason(claudeOnly.callEngines, 'cascade'), undefined);
  assert.match(reason(claudeOnly.liveProviders, 'openai')!, /OpenAI/);
  assert.match(reason(claudeOnly.liveProviders, 'google')!, /Google/);
  assert.match(reason(claudeOnly.dictationBackends, 'gemini')!, /Google/);
  assert.equal(reason(claudeOnly.dictationBackends, 'local'), undefined);
  assert.equal(reason(claudeOnly.dictationBackends, 'auto'), undefined);
  assert.match(reason(claudeOnly.ttsBackends, 'local')!, /Kokoro/);
  assert.equal(reason(claudeOnly.ttsBackends, 'system'), undefined);
  assert.ok(claudeOnly.presetGroups.every((g) => /needs|download/.test(g.group)));

  const geminiOnly = voiceChoices({ openai: false, google: true, compatible: false, offlineStt: false, offlineTts: true });
  assert.equal(reason(geminiOnly.callEngines, 'pinned'), undefined);
  assert.equal(reason(geminiOnly.liveProviders, 'google'), undefined);
  assert.match(reason(geminiOnly.liveProviders, 'openai')!, /OpenAI/);
  assert.equal(geminiOnly.presetGroups.find((g) => g.group.startsWith('Gemini'))!.group, 'Gemini live voice');

  assert.equal(optionLabel({ label: 'OpenAI (cloud)', unavailableReason: 'Needs an OpenAI API key' }), 'OpenAI (cloud) (needs an OpenAI API key)');
  assert.match(optionDescription(claudeOnly.dictationBackends, 'openai')!, /^Needs an OpenAI API key\. /);
});

test('the speech server address may stay empty until the server is chosen, then must be on this computer', () => {
  assert.equal(whisperServerProblem('', false), null);
  assert.match(whisperServerProblem('', true) ?? '', /Enter the address/);
  assert.equal(whisperServerProblem('http://127.0.0.1:8080/v1', true), null);
  assert.match(whisperServerProblem('http://localhost:8080/v1', true) ?? '', /127\.0\.0\.1/);
  assert.match(whisperServerProblem('https://speech.example.com/v1', false) ?? '', /127\.0\.0\.1/);
});

test('the speech server is offered with no key and named in the status', () => {
  const choices = voiceChoices(voiceAvailability([], null));
  const server = choices.dictationBackends.find((option) => option.value === 'whisper-server');
  assert.ok(server);
  assert.equal(server.unavailableReason, undefined);
});

test('Groq needs a key only while it is chosen, and the key status never shows the key', () => {
  assert.equal(speechKeyProblem(false, false, false, false), null);
  assert.match(speechKeyProblem(true, false, false, false) ?? '', /Enter the key/);
  assert.equal(speechKeyProblem(true, false, true, false), null);
  assert.equal(speechKeyProblem(true, true, false, false), null);
  assert.match(speechKeyProblem(true, true, false, true) ?? '', /Enter the key/);
  assert.match(speechKeyStatus(true, false), /saved in your system keychain/);
  assert.match(speechKeyStatus(true, true), /will be removed/);
  const groq = voiceChoices(voiceAvailability([], null)).dictationBackends.find((option) => option.value === 'groq');
  assert.ok(groq);
  assert.equal(groq.unavailableReason, undefined);
});
