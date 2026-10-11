import { afterEach, describe, expect, it, vi } from 'vitest';
import { desktopAgentConfig } from '../../src/services/settings/agentConfig.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { SettingsStore } from '../../src/services/settings/store.js';
import { vmEnvironmentProfileSchema } from '../../src/services/settings/vmEnvironments.js';

const encryption = { available: true, backend: 'gnome_libsecret' };
const backend = {
  isEncryptionAvailable: () => encryption.available,
  getSelectedStorageBackend: () => encryption.backend,
  // Verify the storage boundary without invoking the user's keychain.
  encryptString: (value: string) => Buffer.from(value.split('').reverse().join('')),
  decryptString: (value: Buffer) => value.toString().split('').reverse().join(''),
};
import { CredentialStore } from '../../../../apps/desktop/src/main/settings/credentialStore.js';
import { DesktopSettingsService } from '../../../../apps/desktop/src/main/settings/settingsService.js';

const homes: string[] = [];
afterEach(() => {
  homes.splice(0).forEach((home) => fs.rmSync(home, { recursive: true, force: true }));
  encryption.available = true;
  encryption.backend = 'gnome_libsecret';
  vi.unstubAllEnvs();
});
const makeService = () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-credentials-'));
  homes.push(home);
  return new DesktopSettingsService(new SettingsStore(home), new CredentialStore(home, backend));
};
const input = {
  id: 'openai' as const,
  model: 'test-chat',
  endpoint: 'https://api.openai.com/v1',
  apiKey: 'secret-test-key',
  makeDefault: true,
  revision: 0,
};

describe('Desktop VM environments', () => {
  it('persists multiple environments and switches runtime values without changing unrelated preferences', () => {
    const service = makeService();
    const first = vmEnvironmentProfileSchema.parse({ id: 'one', name: 'Python', provider: 'docker', image: 'example/python:1', environment: ['EXAMPLE=one'] });
    const second = vmEnvironmentProfileSchema.parse({ id: 'two', name: 'Lima', provider: 'lima', instance: 'my-vm', environment: ['EXAMPLE=two'] });
    const initial = service.snapshot();
    const saved = service.savePreferences({ ...initial.preferences, vmEnvironments: [first, second], vmActiveEnvironmentId: 'one', revision: initial.revision });
    expect(service.runtimeValue('VM_PROVIDER')).toBe('docker');
    expect(service.runtimeValue('VM_ENVIRONMENT')).toBe('["EXAMPLE=one"]');
    const next = service.savePreferences({ ...saved.preferences, vmActiveEnvironmentId: 'two', revision: saved.revision });
    const restored = new DesktopSettingsService(service.store, new CredentialStore(service.store.directory, backend));
    expect(restored.runtimeValue('VM_PROVIDER')).toBe('lima');
    expect(restored.runtimeValue('VM_LIMA_INSTANCE')).toBe('my-vm');
    expect(restored.runtimeValue('VM_ENVIRONMENT')).toBe('["EXAMPLE=two"]');
    expect(next.preferences.temperature).toBe(initial.preferences.temperature);
    expect(() => service.savePreferences({ ...saved.preferences, revision: saved.revision })).toThrow('Settings changed');
  });

  it('preserves the active environment when deletion or runtime preparation fails', () => {
    const service = makeService();
    const first = vmEnvironmentProfileSchema.parse({ id: 'one', name: 'Native' });
    const snapshot = service.snapshot();
    const saved = service.savePreferences({ ...snapshot.preferences, vmEnvironments: [first], vmActiveEnvironmentId: 'one', revision: snapshot.revision });
    expect(() => service.savePreferences({ ...saved.preferences, vmEnvironments: [], revision: saved.revision })).toThrow();
    expect(() => service.savePreferences({ ...saved.preferences, vmEnvironments: [{ ...first, provider: 'docker' }], revision: saved.revision }, () => { throw new Error('Preparation failed'); })).toThrow('Preparation failed');
    expect(service.snapshot().preferences.vmEnvironments).toEqual([first]);
  });
});

describe('Desktop credentials', () => {
  it('binds connector references to their workspace', () => {
    const service = makeService();
    const id = service.storeIntegrationSecret('connector-secret', '/workspace/a');
    expect(service.getIntegrationSecret(id, '/workspace/a')).toBe('connector-secret');
    expect(() => service.getIntegrationSecret(id, '/workspace/b')).toThrow('another workspace');
    expect(() => service.getIntegrationSecret(id)).toThrow('another workspace');
  });
  it('binds a legacy connector reference in place on first use', () => {
    const service = makeService();
    const id = service.storeIntegrationSecret('legacy-secret');
    expect(service.getIntegrationSecret(id, '/workspace/a')).toBe('legacy-secret');
    const restored = new DesktopSettingsService(
      service.store,
      new CredentialStore(service.store.directory, backend)
    );
    expect(restored.getIntegrationSecret(id, '/workspace/a')).toBe('legacy-secret');
    expect(() => restored.getIntegrationSecret(id, '/workspace/b')).toThrow('another workspace');
  });
  it('uses the injected OS encryption boundary for connector token documents', () => {
    const service = makeService();
    const credentials = new CredentialStore(service.store.directory, backend);
    const encrypted = credentials.encrypt('token-document');
    expect(encrypted).not.toContain('token-document');
    expect(credentials.decrypt(encrypted)).toBe('token-document');
    encryption.available = false;
    expect(() => credentials.encrypt('new-token')).toThrow('keyring');
    expect(() => credentials.decrypt(encrypted)).toThrow('keyring');
  });
  it('preserves the saved provider and key when the proposed model cannot be prepared', () => {
    const service = makeService();
    service.save(input);
    const before = service.store.read();
    const credentials = path.join(service.store.directory, 'credentials.enc');
    const oldKeys = fs.readFileSync(credentials, 'utf8');
    expect(() =>
      service.save({ ...input, model: 'new-model', apiKey: 'new-key', revision: 1 }, () => {
        expect(service.agentConfig('/workspace').model).toBe('openai:new-model');
        expect(service.resolve('openai').apiKey).toBe('new-key');
        expect(service.store.read()).toEqual(before);
        throw new Error('Runtime preparation failed');
      })
    ).toThrow('Runtime preparation failed');
    expect(service.store.read()).toEqual(before);
    expect(service.resolve('openai').apiKey).toBe(input.apiKey);
    expect(fs.readFileSync(credentials, 'utf8')).toBe(oldKeys);
  });

  it('does not activate a prepared model if writing settings fails, and restores its session key', () => {
    const service = makeService();
    service.save({ ...input, sessionOnly: true });
    const activate = vi.fn();
    vi.spyOn(service.store, 'save').mockImplementationOnce(() => {
      throw new Error('Write failed');
    });
    expect(() =>
      service.save({ ...input, model: 'new-model', apiKey: 'new-key', revision: 1 }, () => {
        expect(service.resolve('openai').apiKey).toBe('new-key');
        return activate;
      })
    ).toThrow('Write failed');
    expect(activate).not.toHaveBeenCalled();
    expect(service.defaultModel()).toBe('openai:test-chat');
    expect(service.resolve('openai').apiKey).toBe(input.apiKey);
  });

  it('commits preferences before activating and preserves them when preparation fails', () => {
    const service = makeService();
    const preferences = service.snapshot().preferences;
    expect(() =>
      service.savePreferences({ ...preferences, temperature: 0.7, revision: 0 }, () => {
        expect(service.agentConfig('/workspace').temperature).toBe(0.7);
        throw new Error('Cannot prepare preferences');
      })
    ).toThrow('Cannot prepare preferences');
    expect(service.store.read().revision).toBe(0);
    const activate = vi.fn(() => expect(service.store.read().preferences.temperature).toBe(0.7));
    service.savePreferences({ ...preferences, temperature: 0.7, revision: 0 }, () => activate);
    expect(activate).toHaveBeenCalledOnce();
  });
  it('persists only encrypted credentials, restores on restart and returns no secret to the UI', () => {
    const service = makeService();
    const snapshot = service.save(input);
    const config = fs.readFileSync(path.join(service.store.directory, 'config.json'), 'utf8');
    const encrypted = fs.readFileSync(
      path.join(service.store.directory, 'credentials.enc'),
      'utf8'
    );
    expect(config).not.toContain(input.apiKey);
    expect(encrypted).not.toContain(input.apiKey);
    expect(JSON.stringify(snapshot)).not.toContain(input.apiKey);
    const restored = new DesktopSettingsService(
      service.store,
      new CredentialStore(service.store.directory, backend)
    );
    expect(restored.resolve('openai').apiKey).toBe(input.apiKey);
    expect(restored.defaultModel()).toBe('openai:test-chat');
    expect(() => restored.save({ ...input, apiKey: 'new-key' })).toThrow('Settings changed');
    expect(restored.resolve('openai').apiKey).toBe(input.apiKey);
  });
  it('supports session-only keys without putting them on disk', () => {
    const service = makeService();
    encryption.available = false;
    expect(() => service.save(input)).toThrow('Secure storage');
    expect(service.store.read().revision).toBe(0);
    expect(service.save({ ...input, sessionOnly: true }).providers[0].source).toBe('session');
    expect(service.resolve('openai').apiKey).toBe(input.apiKey);
    expect(fs.existsSync(path.join(service.store.directory, 'credentials.enc'))).toBe(false);
    expect(
      new DesktopSettingsService(
        service.store,
        new CredentialStore(service.store.directory, backend)
      ).snapshot().needsSetup
    ).toBe(true);
  });
  it('removes a saved credential and requires setup again', () => {
    const service = makeService();
    service.save(input);
    const next = service.save({ ...input, apiKey: undefined, removeKey: true, revision: 1 });
    expect(next.needsSetup).toBe(true);
    expect(service.resolve('openai').apiKey).toBeUndefined();
    expect(
      fs.readFileSync(path.join(service.store.directory, 'credentials.enc'), 'utf8')
    ).not.toContain(input.apiKey.split('').reverse().join(''));
  });
  it('keeps model changes session-only but persists the key when temporary storage is explicitly unchecked', () => {
    const service = makeService();
    service.save({ ...input, sessionOnly: true });
    service.save({ ...input, apiKey: undefined, model: 'second-chat', revision: 1 });
    expect(fs.existsSync(path.join(service.store.directory, 'credentials.enc'))).toBe(false);
    const saved = service.save({ ...input, apiKey: undefined, sessionOnly: false, revision: 2 });
    expect(saved.providers[0].source).toBe('saved');
    const restored = new DesktopSettingsService(
      service.store,
      new CredentialStore(service.store.directory, backend)
    );
    expect(restored.resolve('openai').apiKey).toBe(input.apiKey);
  });
  it('refuses the Linux basic_text backend even if encryption reports available', () => {
    encryption.backend = 'basic_text';
    const service = makeService();
    expect(new CredentialStore(service.store.directory, backend, 'linux').available()).toBe(false);
  });
  it('ignores existing environment credentials, models and approval settings on first launch', () => {
    vi.stubEnv('OPENAI_API_KEY', 'ignored-environment-key');
    vi.stubEnv('FLEXCREW_MODEL', 'openai:ignored-model');
    vi.stubEnv('FLEXCREW_AUTO_APPROVE_SHELL', 'true');
    const service = makeService();
    expect(service.snapshot().needsSetup).toBe(true);
    expect(service.snapshot().providers).toEqual([]);
    expect(service.resolve('openai').apiKey).toBeUndefined();
    expect(service.agentConfig('/workspace').model).toBe('openai:setup-required');
    expect(service.agentConfig('/workspace').autoApproveShell).toBe(false);
    expect(() => service.save({ ...input, apiKey: undefined })).toThrow('Enter an API key');
  });
  it('persists multiple enabled models and preserves them when changing the default model', () => {
    const service = makeService();
    service.save({
      ...input,
      enabledModels: ['test-chat', 'second-chat'],
      modelNames: { 'second-chat': 'Second model' },
    });
    const next = service.save({ ...input, apiKey: undefined, model: 'second-chat', revision: 1 });
    expect(next.providers[0].enabledModels).toEqual(['test-chat', 'second-chat']);
    expect(next.providers[0].modelNames?.['second-chat']).toBe('Second model');
    expect(service.defaultModel()).toBe('openai:second-chat');
    expect(() =>
      service.save({ ...input, apiKey: undefined, model: 'hidden-model', revision: 2 })
    ).toThrow('enabled model');
  });
  it('persists discovered windows across restarts and model switches, with override precedence', () => {
    const service = makeService();
    service.save({
      ...input,
      enabledModels: ['test-chat', 'second-chat'],
      modelContextWindows: { 'test-chat': 8192, 'second-chat': 65536 },
    });
    expect(service.agentConfig('/workspace').contextWindow).toBe(8192);
    service.save({ ...input, apiKey: undefined, model: 'second-chat', revision: 1 });
    const restored = new DesktopSettingsService(
      service.store,
      new CredentialStore(service.store.directory, backend)
    );
    expect(restored.agentConfig('/workspace').contextWindow).toBe(65536);
    expect(restored.agentConfig('/workspace').contextWindowSource).toBe('provider');
    restored.savePreferences({
      ...restored.snapshot().preferences,
      contextWindow: 32000,
      revision: 2,
    });
    expect(restored.agentConfig('/workspace').contextWindow).toBe(32000);
    expect(restored.agentConfig('/workspace').contextWindowSource).toBe('override');
  });
  it('saves generation and permission preferences without importing environment values', () => {
    const service = makeService();
    const preferences = service.snapshot().preferences;
    const saved = service.savePreferences({
      ...preferences,
      temperature: 0.7,
      maxTokens: 8000,
      permissionMode: 'ask',
      maxBudgetUsd: 3,
      revision: 0,
    });
    expect(saved.preferences.maxTokens).toBe(8000);
    const config = desktopAgentConfig(service.store.read(), '/workspace');
    expect(config.temperature).toBe(0.7);
    expect(config.maxBudgetUsd).toBe(3);
    expect(config.permissionMode).toBe('ask');
    expect(config).not.toHaveProperty('proxyPasswordId');
    expect(() =>
      service.savePreferences({ ...preferences, datahubRunTimeoutMs: -1, revision: 1 })
    ).toThrow();
  });
});

describe('Saved browser proxies', () => {
  const first = { id: 'a2379e4b-52d8-41a9-9dba-37248f9b26a1', name: 'Research', url: 'http://proxy.example:8080', username: 'user', bypass: 'localhost' };
  const second = { ...first, id: 'c6e51b1e-f63e-4718-81f2-bd789b1f84df', name: 'Backup', url: 'https://backup.example:443' };
  it('saves multiple profiles, switches and disables routing, and keeps secrets out of snapshots', () => {
    const service = makeService();
    let snapshot = service.snapshot();
    snapshot = service.savePreferences({ ...snapshot.preferences, revision: snapshot.revision, browserProxies: { activeId: first.id, profiles: [{ ...first, password: 'secret-one' }, { ...second, password: 'secret-two' }] } });
    expect(service.proxySettings()).toMatchObject({ url: first.url, password: 'secret-one' });
    expect(JSON.stringify(snapshot)).not.toContain('secret-one');
    expect(snapshot.browserProxies?.profiles).toHaveLength(2);
    const profiles = snapshot.browserProxies!.profiles;
    snapshot = service.savePreferences({ ...snapshot.preferences, revision: snapshot.revision, browserProxies: { activeId: second.id, profiles } });
    const restored = new DesktopSettingsService(service.store, new CredentialStore(service.store.directory, backend));
    expect(restored.proxySettings()).toMatchObject({ url: second.url, password: 'secret-two' });
    snapshot = restored.savePreferences({ ...snapshot.preferences, revision: snapshot.revision, browserProxies: { activeId: null, profiles } });
    expect(restored.proxySettings()).toEqual({});
    expect(snapshot.browserProxies?.profiles).toHaveLength(2);
  });
  it('migrates a legacy proxy without losing its password and clears it on address edits', () => {
    const service = makeService();
    let snapshot = service.snapshot();
    const passwordId = service.credentialVault().put('legacy-secret', false);
    service.store.save({ ...service.read(), preferences: { ...service.read().preferences, proxyUrl: first.url, proxyUsername: first.username, proxyPasswordId: passwordId } }, snapshot.revision);
    snapshot = service.snapshot();
    const catalog = snapshot.browserProxies!;
    snapshot = service.savePreferences({ ...snapshot.preferences, revision: snapshot.revision, browserProxies: catalog });
    expect(service.proxySettings().password).toBe('legacy-secret');
    expect(service.read().preferences.proxyPasswordId).toBeUndefined();
    service.savePreferences({ ...snapshot.preferences, revision: snapshot.revision, browserProxies: { ...catalog, profiles: catalog.profiles.map(profile => ({ ...profile, url: second.url })) } });
    expect(service.proxySettings().password).toBeUndefined();
    expect(service.credentialVault().has(passwordId)).toBe(false);
  });
  it('rejects invalid selections and duplicate ids and rolls back failed secret writes', () => {
    const service = makeService();
    const snapshot = service.snapshot();
    const save = (browserProxies: NonNullable<Parameters<typeof service.savePreferences>[0]['browserProxies']>) => service.savePreferences({ ...snapshot.preferences, revision: snapshot.revision, browserProxies });
    expect(() => save({ activeId: second.id, profiles: [first] })).toThrow();
    expect(() => save({ activeId: first.id, profiles: [first, first] })).toThrow();
    const remove = vi.spyOn(service.credentialVault(), 'remove');
    expect(() => save({ activeId: first.id, profiles: [{ ...first, password: 'new-secret' }, { ...second, username: '', password: 'invalid' }] })).toThrow('username');
    expect(remove).toHaveBeenCalledOnce();
    expect(service.snapshot().revision).toBe(snapshot.revision);
    expect(service.proxySettings()).toEqual({});
  });
});
