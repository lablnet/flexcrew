import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { desktopAgentConfig } from '../../../src/services/settings/agentConfig.js';
import { SettingsStore } from '../../../src/services/settings/store.js';
import { CredentialStore } from '../../../../../apps/desktop/src/main/settings/credentialStore.js';
import { DesktopSettingsService } from '../../../../../apps/desktop/src/main/settings/settingsService.js';

// A reversible stand-in for the OS keychain so the storage boundary is tested without it.
const backend = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => 'gnome_libsecret',
  encryptString: (value: string) => Buffer.from(value.split('').reverse().join('')),
  decryptString: (value: Buffer) => value.toString().split('').reverse().join(''),
};

const homes: string[] = [];
afterEach(() => homes.splice(0).forEach((home) => fs.rmSync(home, { recursive: true, force: true })));

function makeService() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-speech-key-'));
  homes.push(home);
  return new DesktopSettingsService(new SettingsStore(home), new CredentialStore(home, backend));
}

describe('the Groq key for speech to text', () => {
  it('is stored encrypted, never returned to the window or the agents, and read only by the host', () => {
    const service = makeService();
    const start = service.snapshot();
    expect(start.hasGroqSpeechKey).toBe(false);
    expect(service.groqSpeechKey()).toBeUndefined();
    const saved = service.savePreferences({ ...start.preferences, voiceDictationBackend: 'groq', groqSpeechKey: ' gsk-secret ', revision: start.revision });
    expect(saved.hasGroqSpeechKey).toBe(true);
    expect(JSON.stringify(saved)).not.toContain('gsk-secret');
    expect(saved.preferences).not.toHaveProperty('voiceGroqKeyId');
    expect(fs.readFileSync(path.join(service.store.directory, 'config.json'), 'utf8')).not.toContain('gsk-secret');
    expect(JSON.stringify(desktopAgentConfig(service.store.read(), '/workspace'))).not.toContain('voiceGroqKeyId');
    expect(service.groqSpeechKey()).toBe('gsk-secret');
  });

  it('is kept when other pages save, replaced by a new key, refused when malformed, and removed on request', () => {
    const service = makeService();
    const start = service.snapshot();
    const first = service.savePreferences({ ...start.preferences, groqSpeechKey: 'gsk-one', revision: start.revision });
    const other = service.savePreferences({ ...first.preferences, voiceSpeechRate: 1.25, revision: first.revision });
    expect(service.groqSpeechKey()).toBe('gsk-one');
    expect(() => service.savePreferences({ ...other.preferences, groqSpeechKey: 'has space', revision: other.revision })).toThrow(/does not look right/);
    expect(service.groqSpeechKey()).toBe('gsk-one');
    const replaced = service.savePreferences({ ...other.preferences, groqSpeechKey: 'gsk-two', revision: other.revision });
    expect(service.groqSpeechKey()).toBe('gsk-two');
    // The replaced key is gone from the keychain file, not only unlinked.
    expect(fs.readFileSync(path.join(service.store.directory, 'credentials.enc'), 'utf8')).not.toContain('eno-ksg');
    const removed = service.savePreferences({ ...replaced.preferences, removeGroqSpeechKey: true, revision: replaced.revision });
    expect(removed.hasGroqSpeechKey).toBe(false);
    expect(service.groqSpeechKey()).toBeUndefined();
    expect(fs.readFileSync(path.join(service.store.directory, 'credentials.enc'), 'utf8')).not.toContain('owt-ksg');
  });
});
