import assert from 'node:assert/strict';

/**
 * Settings → Voice, speech services that need more than a choice: a Whisper server on this
 * computer (an address, only on this computer) and Groq (a key kept in the system keychain, never
 * shown back). Save waits until either is usable; the key never reaches the window.
 */
export default async function voiceSettingsGroup(t) {
  const { evaluate, runFromPalette, sleep, step, waitFor } = t;
  const choose = (value) => evaluate(`(() => { const el = document.getElementById('setting-voiceDictationBackend'); el.closest('details').open = true; const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const type = (id, text) => evaluate(`(() => { const el = document.getElementById(${JSON.stringify(id)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, ${JSON.stringify(text)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const saveButton = `[...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Save'))`;
  const saveDisabled = () => evaluate(`${saveButton}?.disabled ?? null`);

  assert.ok(await runFromPalette('Voice', 'Voice'), 'The palette opens Voice settings');
  await waitFor(async () => evaluate(`!!document.getElementById('setting-voiceDictationBackend')`), 'Voice settings did not open');
  const before = await evaluate('window.agentApi.getSettings()');

  // The offline models: all four Whisper sizes are offered, pinned like the others.
  await waitFor(async () => evaluate(`['Whisper Tiny', 'Whisper Base', 'Whisper Small', 'Whisper Large v3 Turbo'].every((name) => document.body.textContent.includes(name))`), 'Settings lists the four offline Whisper models');
  const offline = await evaluate('window.agentApi.getOfflineVoiceModels ? window.agentApi.getOfflineVoiceModels() : null');
  if (offline) assert.deepEqual(offline.models.filter((m) => m.spec.kind === 'stt').map((m) => m.spec.id), ['whisper-tiny', 'whisper-base', 'whisper-small', 'whisper-large-v3-turbo']);

  // A Whisper server on this computer: only a loopback address is accepted.
  await choose('whisper-server');
  await waitFor(async () => evaluate(`!!document.getElementById('setting-voiceWhisperServerUrl')`), 'The address field shows for the speech server');
  await waitFor(async () => (await saveDisabled()) === true, 'Save waits for an address');
  await type('setting-voiceWhisperServerUrl', 'http://localhost:8080/v1');
  await waitFor(async () => evaluate(`document.body.innerText.includes('must listen on 127.0.0.1')`), 'A name such as localhost is refused');
  await waitFor(async () => (await saveDisabled()) === true, 'Save waits for an address on this computer');
  await type('setting-voiceWhisperServerUrl', 'http://127.0.0.1:8080/v1');
  await waitFor(async () => (await saveDisabled()) === false, 'Save is offered for a loopback address');
  // The host refuses an address off this computer however it is sent.
  const refused = await evaluate(`(async () => { const s = await window.agentApi.getSettings(); try { await window.agentApi.savePreferences({ ...s.preferences, voiceWhisperServerUrl: 'http://10.0.0.5:8080/v1', revision: s.revision }); return 'saved'; } catch (e) { return String(e.message); } })()`);
  assert.match(refused, /on this computer/, 'The host refuses an address off this computer');

  // Groq: a key, kept by the host, never shown back.
  await choose('groq');
  await waitFor(async () => evaluate(`!!document.getElementById('setting-groqSpeechKey')`), 'The key field shows for Groq');
  await waitFor(async () => (await saveDisabled()) === true, 'Save waits for a Groq key');
  await type('setting-groqSpeechKey', 'gsk_realapp_secret');
  await waitFor(async () => (await saveDisabled()) === false, 'Save is offered with a key');
  await evaluate(`${saveButton}.click()`);
  await waitFor(async () => (await evaluate('window.agentApi.getSettings()')).hasGroqSpeechKey === true, 'The Groq key was saved');
  await sleep(200);
  const after = await evaluate('window.agentApi.getSettings()');
  assert.equal(after.preferences.voiceDictationBackend, 'groq');
  assert.equal(JSON.stringify(after).includes('gsk_realapp_secret'), false, 'The key never comes back to the window');
  await waitFor(async () => (await evaluate(`document.getElementById('setting-groqSpeechKey').value`)) === '', 'The field is emptied after saving');
  assert.equal(await evaluate(`document.body.innerHTML.includes('gsk_realapp_secret')`), false, 'The key is not in the page');

  // Put the previous choice back and forget the key, so later groups see the settings they expect.
  await evaluate(`(async () => { const s = await window.agentApi.getSettings(); await window.agentApi.savePreferences({ ...s.preferences, voiceDictationBackend: ${JSON.stringify(before.preferences.voiceDictationBackend)}, voiceWhisperServerUrl: ${JSON.stringify(before.preferences.voiceWhisperServerUrl ?? '')}, removeGroqSpeechKey: true, revision: s.revision }); return true; })()`);
  assert.equal((await evaluate('window.agentApi.getSettings()')).hasGroqSpeechKey, false, 'The key is removed again');
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  step('voice-settings: the four offline Whisper models are listed; a speech server on this computer takes only a loopback address (in the page and in the host); Groq needs a key, which is saved by the host, emptied from the field and never returned to the window');
}
