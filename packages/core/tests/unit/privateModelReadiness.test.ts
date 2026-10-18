import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { privacyPreferencesSchema } from '../../src/services/privacy/policy.js';
import { checkPrivateModel } from '../../../../apps/desktop/src/main/privacy/modelReadiness.js';
import { DesktopSettingsService } from '../../../../apps/desktop/src/main/settings/settingsService.js';
import { CredentialStore } from '../../../../apps/desktop/src/main/settings/credentialStore.js';
import { SettingsStore } from '../../src/services/settings/store.js';

const config = { ...privacyPreferencesSchema.parse({ privateModel: 'ollama:local:latest' }), providers: [{ id: 'ollama', model: 'local:latest', endpoint: 'http://localhost:11434' }] };
const homes: string[] = [];
afterEach(() => { vi.unstubAllGlobals(); homes.splice(0).forEach(home => rmSync(home, { recursive: true, force: true })); });
const response = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

describe('installed local-model prerequisite', () => {
  it('does not probe a remote endpoint, disabled model or local cloud CLI', async () => {
    const fetcher = vi.fn();
    for (const providers of [[], [{ ...config.providers[0], endpoint: 'https://remote.example.com' }], [{ ...config.providers[0], enabledModels: [] }], [{ id: 'claude-cli', model: 'default', endpoint: 'local://claude-cli' }]]) {
      expect((await checkPrivateModel({ ...config, providers }, fetcher)).ready).toBe(false);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('requires installed local Ollama weights and rejects cloud model metadata', async () => {
    for (const models of [[], [{ name: 'other', size: 100 }], [{ name: 'local:latest', size: 0 }], [{ name: 'local:latest', size: 100, remote_host: 'cloud.example.com' }], [{ name: 'local:latest', size: 100, remote_model: 'cloud' }]]) {
      expect((await checkPrivateModel(config, vi.fn(async () => response({ models })))).ready).toBe(false);
    }
    const fetcher = vi.fn(async () => response({ models: [{ name: 'local:latest', size: 1234 }] }));
    expect((await checkPrivateModel(config, fetcher)).ready).toBe(true);
    expect(fetcher.mock.calls[0][0]).toBe('http://127.0.0.1:11434/api/tags');
    const cloud = { ...config, privateModel: 'ollama:remote:cloud', providers: [{ ...config.providers[0], model: 'remote:cloud' }] };
    expect((await checkPrivateModel(cloud, fetcher)).ready).toBe(false);
    const cloudSuffix = { ...config, privateModel: 'ollama:model:120b-cloud', providers: [{ ...config.providers[0], model: 'model:120b-cloud' }] };
    expect((await checkPrivateModel(cloudSuffix, fetcher)).ready).toBe(false);
  });

  it('checks a configured compatible server and bounds malformed or unreachable responses', async () => {
    const compatible = { ...config, privateModel: 'compatible:loaded', providers: [{ id: 'compatible', model: 'loaded', endpoint: 'http://127.0.0.1:1234/v1' }] };
    const fetcher = vi.fn(async (_url: unknown, _options?: RequestInit) => response({ data: [{ id: 'loaded' }] }));
    expect((await checkPrivateModel(compatible, fetcher, 'local-fixture-key')).ready).toBe(true);
    expect(fetcher.mock.calls[0]).toMatchObject(['http://127.0.0.1:1234/v1/models', { redirect: 'error', headers: { Authorization: 'Bearer local-fixture-key' } }]);
    expect((await checkPrivateModel(config, vi.fn(async () => { throw new Error('offline'); }))).ready).toBe(false);
    expect((await checkPrivateModel(config, vi.fn(async () => new Response('not json')))).ready).toBe(false);
    expect((await checkPrivateModel(config, vi.fn(async () => new Response('x'.repeat(4 * 1024 * 1024 + 1))))).ready).toBe(false);
  });

  it('rejects activation without a fresh host verification and stays private if the model later disappears', async () => {
    const home = mkdtempSync(join(tmpdir(), 'flexcrew-private-settings-'));
    homes.push(home);
    const backend = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'gnome_libsecret', encryptString: (value: string) => Buffer.from(value), decryptString: (value: Buffer) => value.toString() };
    const service = new DesktopSettingsService(new SettingsStore(home), new CredentialStore(home, backend));
    const saved = service.save({ id: 'ollama', model: 'local:latest', endpoint: 'http://127.0.0.1:11434', revision: 0, makeDefault: true });
    const input = { ...saved.preferences, privateMode: true, privateModel: 'ollama:local:latest', revision: saved.revision };
    expect(() => service.savePreferences(input)).toThrow('Verify');
    vi.stubGlobal('fetch', vi.fn(async () => response({ models: [{ name: 'local:latest', size: 1000 }] })));
    expect((await service.verifyPrivateModel(input.privateModel)).ready).toBe(true);
    const active = service.savePreferences(input);
    expect(active.preferences.privateMode).toBe(true);
    expect(service.defaultModel()).toBe(input.privateModel);
    expect(() => service.save({ id: 'ollama', model: 'local:latest', enabledModels: [], endpoint: 'http://127.0.0.1:11434', revision: active.revision })).toThrow('requires its configured local model');
    vi.stubGlobal('fetch', vi.fn(async () => response({ models: [] })));
    expect((await service.verifyPrivateModel(input.privateModel)).ready).toBe(false);
    // An unrelated save works while the server is stopped; only enabling or switching the model needs a probe.
    expect(service.privateModeNeedsVerification({ ...active.preferences })).toBe(false);
    expect(service.privateModeNeedsVerification({ ...active.preferences, privateModel: 'ollama:other' })).toBe(true);
    expect(service.savePreferences({ ...active.preferences, revision: active.revision }).preferences.privateMode).toBe(true);
    expect(service.snapshot().preferences.privateMode).toBe(true);
    expect(service.savePreferences({ ...service.snapshot().preferences, privateMode: false, revision: service.snapshot().revision }).preferences.privateMode).toBe(false);
  });

  it('does not reuse a model verification after a concurrent settings revision changes', async () => {
    const home = mkdtempSync(join(tmpdir(), 'flexcrew-private-stale-'));
    homes.push(home);
    const backend = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'gnome_libsecret', encryptString: (value: string) => Buffer.from(value), decryptString: (value: Buffer) => value.toString() };
    const service = new DesktopSettingsService(new SettingsStore(home), new CredentialStore(home, backend));
    const snapshot = service.save({ id: 'ollama', model: 'local:latest', endpoint: 'http://127.0.0.1:11434', revision: 0 });
    vi.stubGlobal('fetch', vi.fn(async () => response({ models: [{ name: 'local:latest', size: 1000 }] })));
    await service.verifyPrivateModel('ollama:local:latest');
    service.store.save(service.store.read(), snapshot.revision);
    expect(() => service.savePreferences({ ...snapshot.preferences, privateMode: true, privateModel: 'ollama:local:latest', revision: snapshot.revision + 1 })).toThrow('Verify');
  });
});
