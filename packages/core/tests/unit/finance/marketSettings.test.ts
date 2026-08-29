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
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-market-settings-'));
  homes.push(home);
  return new DesktopSettingsService(new SettingsStore(home), new CredentialStore(home, backend));
}

describe('market data settings', () => {
  it('is off by default and needs no key for exchange rates only', () => {
    const service = makeService();
    const snapshot = service.snapshot();
    expect(snapshot.preferences).toMatchObject({ marketDataEnabled: false, marketPriceProvider: 'none' });
    expect(snapshot.hasMarketApiKey).toBe(false);
    expect(service.marketDataConfig()).toEqual({ settings: { enabled: false, priceProvider: 'none' } });
    const saved = service.savePreferences({ ...snapshot.preferences, marketDataEnabled: true, revision: snapshot.revision });
    expect(service.marketDataConfig()).toEqual({ settings: { enabled: true, priceProvider: 'none' } });
    expect(saved.hasMarketApiKey).toBe(false);
  });

  it('stores the key encrypted, never returns it to the renderer, and resolves it for lookups', () => {
    const service = makeService();
    const start = service.snapshot();
    const saved = service.savePreferences({ ...start.preferences, marketDataEnabled: true, marketPriceProvider: 'twelvedata', marketApiKey: ' td-secret ', revision: start.revision });
    expect(saved.hasMarketApiKey).toBe(true);
    expect(JSON.stringify(saved)).not.toContain('td-secret');
    expect(saved.preferences).not.toHaveProperty('marketApiKeyId');
    expect(fs.readFileSync(path.join(service.store.directory, 'config.json'), 'utf8')).not.toContain('td-secret');
    expect(service.marketDataConfig()).toEqual({ settings: { enabled: true, priceProvider: 'twelvedata' }, apiKey: 'td-secret' });
    expect(desktopAgentConfig(service.store.read(), '/workspace')).not.toHaveProperty('marketApiKeyId');
  });

  it('keeps the key when other settings pages save, and requires a new key for a new provider', () => {
    const service = makeService();
    const start = service.snapshot();
    const withKey = service.savePreferences({ ...start.preferences, marketDataEnabled: true, marketPriceProvider: 'twelvedata', marketApiKey: 'td-secret', revision: start.revision });
    // For example the Voice page saving its own fields.
    const voice = service.savePreferences({ ...withKey.preferences, voiceSpeechRate: 1.25, revision: withKey.revision });
    expect(voice.hasMarketApiKey).toBe(true);
    expect(() => service.savePreferences({ ...voice.preferences, marketPriceProvider: 'alphavantage', revision: voice.revision })).toThrow(/Enter the API key/);
    const switched = service.savePreferences({ ...voice.preferences, marketPriceProvider: 'alphavantage', marketApiKey: 'av-secret', revision: voice.revision });
    expect(service.marketDataConfig().apiKey).toBe('av-secret');
    expect(switched.hasMarketApiKey).toBe(true);
  });

  it('forgets the key when removed or when prices are turned off, and rejects malformed keys', () => {
    const service = makeService();
    const start = service.snapshot();
    const withKey = service.savePreferences({ ...start.preferences, marketDataEnabled: true, marketPriceProvider: 'twelvedata', marketApiKey: 'td-secret', revision: start.revision });
    expect(() => service.savePreferences({ ...withKey.preferences, marketApiKey: 'has space', revision: withKey.revision })).toThrow(/does not look right/);
    const removed = service.savePreferences({ ...withKey.preferences, marketPriceProvider: 'none', revision: withKey.revision });
    expect(removed.hasMarketApiKey).toBe(false);
    expect(fs.readFileSync(path.join(service.store.directory, 'credentials.enc'), 'utf8')).not.toContain('terces-dt');
    const again = service.savePreferences({ ...removed.preferences, marketPriceProvider: 'twelvedata', marketApiKey: 'td-two', revision: removed.revision });
    const cleared = service.savePreferences({ ...again.preferences, removeMarketApiKey: true, revision: again.revision });
    expect(cleared.hasMarketApiKey).toBe(false);
    expect(cleared.preferences.marketPriceProvider).toBe('twelvedata');
    expect(service.marketDataConfig().apiKey).toBeUndefined();
  });
});
