import { publicProxies, savedProxies, updateProxies } from './browserProxyProfiles.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { activeVmEnvironment } from '@flexcrew/core/services/settings/vmEnvironments.js';
import { setConnectorSecretCodec } from '@flexcrew/core/services/connectors/tokenStore.js';
import { SettingsStore } from '@flexcrew/core/services/settings/store.js';
import {
  allProviderCatalog,
  isLocalAgent,
  providerNeedsKey,
  providerSettingsSchema,
  type ProviderId,
  type ProviderInput,
  type SettingsSnapshot,
  type ModelDiscovery,
  type AppSettings,
} from '@flexcrew/core/services/settings/types.js';
import {
  preferencesSchema,
  type PreferencesInput,
} from '@flexcrew/core/services/settings/preferences.js';
import { desktopAgentConfig } from '@flexcrew/core/services/settings/agentConfig.js';
import { CredentialStore } from './credentialStore.js';
import { discoverModels, KeyRefusedError, validateEndpoint } from './providerDiscovery.js';
import { discoverLocalAgentModels } from '../localAgents/models.js';
import { setMcpCredentialResolver } from '@flexcrew/core/services/mcp/credentials.js';
import { MarketDataError } from '@flexcrew/core/services/finance/markets/errors.js';
import type { MarketDataRuntimeConfig } from '@flexcrew/core/services/finance/markets/runtime.js';
import { privateModeNeedsProbe, privateModelProvider, type PrivateModeReadiness } from '@flexcrew/core/services/privacy/policy.js';
import { checkPrivateModel } from '../privacy/modelReadiness.js';

interface RealtimeModelsEntry {
  endpoint: string;
  models: string[];
}

type PrepareActivation = () => (() => void) | undefined;

const privateVerificationKey = (model: string, endpoint: string) => `${model}\n${endpoint}`;
/** Cloud providers whose key Save checks first. Local servers and OpenAI-compatible ones vary too much to judge. */
const CHECKED_PROVIDERS: ReadonlySet<ProviderId> = new Set<ProviderId>(['anthropic', 'openai', 'google']);

/** A pasted key must be short and have no spaces; refused before any credential is written. */
function assertKeyShape(secret: string | undefined): void {
  if (secret && (secret.length > 512 || /\s/.test(secret)))
    throw new Error('That API key does not look right. Paste it again without spaces.');
}

/** What a save does to a key saved for one speech service: keep it, forget it, or store a new one. */
function nextSpeechKey(value: string | undefined, remove: boolean | undefined): { action: 'keep' | 'clear' } | { action: 'replace'; value: string } {
  const secret = value?.trim();
  assertKeyShape(secret);
  if (remove) return { action: 'clear' };
  return secret ? { action: 'replace', value: secret } : { action: 'keep' };
}

export class DesktopSettingsService {
  private draft?: AppSettings;
  private credentialStore?: CredentialStore;
  private resolvedStore?: SettingsStore;
  private readonly sessionCredentials = new Map<ProviderId, string>();
  private readonly cache = new Map<string, ModelDiscovery>();
  /** Fresh local-model probes, one per model and endpoint, so concurrent checks cannot erase each other. */
  private readonly privateVerifications = new Map<string, { revision: number; checkedAt: number }>();
  /** Realtime voice models per provider, persisted with the endpoint they were discovered on. */
  private realtimeModels?: Partial<Record<'openai' | 'google', RealtimeModelsEntry>>;

  constructor(
    private readonly suppliedStore?: SettingsStore,
    credentials?: CredentialStore
  ) {
    this.credentialStore = credentials;
  }

  // FLEXCREW_HOME is an optional launch-time data location, never loaded from a .env file.
  get store(): SettingsStore {
    return this.suppliedStore ?? (this.resolvedStore ??= new SettingsStore());
  }
  /** The OS-encrypted store, for secrets other parts of the app save on the user's behalf (SSH passwords). */
  credentialVault(): CredentialStore {
    return this.credentials;
  }

  private get credentials(): CredentialStore {
    return (this.credentialStore ??= new CredentialStore(this.store.directory));
  }

  private read(): AppSettings {
    return this.draft ?? this.store.read();
  }

  /** Give synchronous runtime preparation access to proposed settings without publishing them. */
  private commit(next: AppSettings, prepare?: PrepareActivation): void {
    if (next.preferences.privateMode && !privateModelProvider({ ...next.preferences, providers: next.providers })) {
      throw new Error('Private mode requires its configured local model. Turn private mode off before removing or disabling that model.');
    }
    const previous = this.store.read();
    if (previous.preferences.privateMode && previous.preferences.privateModel === next.preferences.privateModel) {
      const before = privateModelProvider({ ...previous.preferences, providers: previous.providers });
      const after = privateModelProvider({ ...next.preferences, providers: next.providers });
      if (next.preferences.privateMode && before?.endpoint !== after?.endpoint) throw new Error('Turn private mode off before changing its local server address.');
    }
    let activate: (() => void) | undefined;
    this.draft = next;
    try {
      activate = prepare?.();
    } finally {
      this.draft = undefined;
    }
    this.store.save(next, next.revision);
    activate?.();
  }

  private removeCredential(id?: string): void {
    if (id) {
      try {
        this.credentials.remove(id);
      } catch {
        /* A cleanup failure must not mask the operation result. */
      }
    }
  }

  installMcpCredentials(): void {
    setMcpCredentialResolver((id, root) => this.getIntegrationSecret(id, root));
    setConnectorSecretCodec({
      encode: (value) => this.credentials.encrypt(value),
      decode: (value) => this.credentials.decrypt(value),
    });
  }

  storeIntegrationSecret(value: string, root?: string): string {
    return this.credentials.put(
      root ? 'flexcrew-workspace:' + JSON.stringify({ root: path.resolve(root), value }) : value,
      false
    );
  }
  getIntegrationSecret(id: string, root?: string): string | undefined {
    const value = this.credentials.get(id);
    if (!value?.startsWith('flexcrew-workspace:')) {
      if (value && root)
        this.credentials.replace(
          id,
          'flexcrew-workspace:' + JSON.stringify({ root: path.resolve(root), value })
        );
      return value;
    }
    const saved = JSON.parse(value.slice('flexcrew-workspace:'.length)) as {
      root: string;
      value: string;
    };
    if (!root || path.resolve(root) !== saved.root)
      throw new Error('This connector credential belongs to another workspace.');
    return saved.value;
  }
  removeIntegrationSecret(id: string): void {
    this.credentials.remove(id);
  }

  resolve(id: ProviderId): { apiKey?: string; baseURL: string; workspaceId?: string } {
    const saved = this.read().providers.find((p) => p.id === id);
    return {
      apiKey: this.sessionCredentials.get(id) ?? this.credentials.get(saved?.credentialId),
      baseURL: saved?.endpoint ?? allProviderCatalog.find((p) => p.id === id)!.endpoint,
      workspaceId: saved?.workspaceId,
    };
  }

  snapshot(): SettingsSnapshot {
    const settings = this.store.read();
    const providers = allProviderCatalog.flatMap<SettingsSnapshot['providers'][number]>((p) => {
      const saved = settings.providers.find((s) => s.id === p.id);
      const session = this.sessionCredentials.has(p.id);
      if (saved) {
        const { credentialId: _credentialId, ...publicProvider } = saved;
        return [
          {
            ...publicProvider,
            hasKey: session || this.credentials.has(saved.credentialId),
            source: session ? ('session' as const) : ('saved' as const),
          },
        ];
      }
      return [];
    });
    const defaultProvider = settings.preferences.privateMode ? settings.preferences.privateModel.split(':')[0] as ProviderId : settings.defaultProvider;
    const offeredProviders = settings.preferences.privateMode ? providers.filter(provider => provider.id === defaultProvider).map(provider => ({
      ...provider, model: settings.preferences.privateModel.slice(defaultProvider!.length + 1),
      enabledModels: [settings.preferences.privateModel.slice(defaultProvider!.length + 1)],
    })) : providers;
    const selected = providers.find((p) => p.id === defaultProvider);
    const { proxyPasswordId, marketApiKeyId, voiceGroqKeyId, ...preferences } = settings.preferences;
    return {
      revision: settings.revision,
      defaultProvider,
      providers: offeredProviders,
      preferences,
      hasProxyPassword: this.credentials.has(proxyPasswordId),
      browserProxies: publicProxies(savedProxies(settings)),
      hasMarketApiKey: this.credentials.has(marketApiKeyId),
      hasGroqSpeechKey: this.credentials.has(voiceGroqKeyId),
      needsSetup:
        !selected?.model ||
        (selected.enabledModels !== undefined &&
          !selected.enabledModels.includes(selected.model)) ||
        (providerNeedsKey(selected.id) && !selected.hasKey),
      secureStorage: this.credentials.available(),
      credentialsLocked: this.credentials.locked(),
      storagePath: this.store.directory,
    };
  }

  /**
   * Moves an unreadable saved-keys file aside (kept as a backup) so keys can be saved again.
   * Every saved key, token and password is in that file, so each one has to be entered again.
   * Returns the snapshot, which then reports `credentialsLocked: false`.
   */
  startFreshCredentials(): SettingsSnapshot {
    this.credentials.startFresh();
    return this.snapshot();
  }

  /**
   * Before a provider is saved with a new key (or a changed Anthropic workspace ID), ask the provider
   * whether it accepts them, with the same free model-list request the card uses. A key the provider
   * refuses is not saved, and the plain reason is thrown for the card to show. Anything else (offline,
   * a timeout, an unusual reply) lets the save go ahead, so a network problem never blocks Settings.
   */
  async checkCredentials(input: ProviderInput): Promise<void> {
    if (input.removeKey || !CHECKED_PROVIDERS.has(input.id)) return;
    const key = input.apiKey?.trim();
    const previous = this.read().providers.find((p) => p.id === input.id);
    const workspaceChanged = input.id === 'anthropic' && input.workspaceId !== undefined && (input.workspaceId || '') !== (previous?.workspaceId || '');
    if (!key && !workspaceChanged) return;
    try {
      await this.models(input.id, input.endpoint, key || undefined, true, input.id === 'anthropic' ? input.workspaceId ?? previous?.workspaceId : undefined);
    } catch (error) {
      if (error instanceof KeyRefusedError) throw error;
    }
  }

  save(input: ProviderInput, prepare?: PrepareActivation): SettingsSnapshot {
    const current = this.store.read();
    if (current.revision !== input.revision)
      throw new Error('Settings changed. Reload before saving.');
    const previous = current.providers.find((p) => p.id === input.id);
    const parsed = providerSettingsSchema.parse({
      ...previous,
      id: input.id,
      model: input.model,
      endpoint: input.endpoint,
      enabledModels: input.enabledModels ?? previous?.enabledModels,
      modelNames: input.modelNames ?? previous?.modelNames,
      modelContextWindows:
        input.modelContextWindows ??
        (input.endpoint === previous?.endpoint ? previous?.modelContextWindows : undefined),
      workspaceId: input.workspaceId ?? previous?.workspaceId,
    });
    if (isLocalAgent(parsed.id)) {
      if (parsed.endpoint !== `local://${parsed.id}` || input.apiKey) {
        throw new Error('Connect a detected local agent from Settings.');
      }
      if (
        input.enabledModels === undefined &&
        parsed.enabledModels?.length === 1 &&
        parsed.enabledModels[0] === 'default'
      ) {
        parsed.enabledModels = undefined;
      }
    } else {
      parsed.endpoint = validateEndpoint(parsed.id, parsed.endpoint);
    }
    if (parsed.enabledModels?.length && !parsed.enabledModels.includes(parsed.model))
      throw new Error('Choose an enabled model as the default.');
    const secret = input.apiKey?.trim();
    if (secret && (secret.length > 16384 || /[\r\n]/.test(secret)))
      throw new Error('Invalid API key.');
    let credentialId = input.removeKey ? undefined : previous?.credentialId;
    const sessionOnly = input.sessionOnly ?? this.sessionCredentials.has(parsed.id);
    const key = input.removeKey
      ? undefined
      : (secret ??
        (input.sessionOnly === false ? this.sessionCredentials.get(parsed.id) : undefined) ??
        (sessionOnly && previous?.credentialId
          ? this.credentials.get(previous.credentialId)
          : undefined));
    if (
      !input.removeKey &&
      providerNeedsKey(parsed.id) &&
      !key &&
      !credentialId &&
      !this.sessionCredentials.has(parsed.id)
    )
      throw new Error('Enter an API key before saving this provider.');
    let newId: string | undefined;
    if (key && sessionOnly) credentialId = undefined;
    if (key && !sessionOnly) newId = credentialId = this.credentials.put(key, false);
    const previousSessionKey = this.sessionCredentials.get(parsed.id);
    if (input.removeKey || (key && !sessionOnly)) this.sessionCredentials.delete(parsed.id);
    else if (key && sessionOnly) this.sessionCredentials.set(parsed.id, key);
    try {
      this.commit(
        {
          ...current,
          defaultProvider:
            input.makeDefault || !current.defaultProvider ? parsed.id : current.defaultProvider,
          providers: [
            ...current.providers.filter((p) => p.id !== parsed.id),
            { ...parsed, credentialId },
          ],
        },
        prepare
      );
    } catch (error) {
      if (previousSessionKey !== undefined)
        this.sessionCredentials.set(parsed.id, previousSessionKey);
      else this.sessionCredentials.delete(parsed.id);
      this.removeCredential(newId);
      throw error;
    }
    this.cache.clear();
    if (previous?.credentialId !== credentialId) this.removeCredential(previous?.credentialId);
    return this.snapshot();
  }

  async models(
    id: ProviderId,
    endpoint?: string,
    apiKey?: string,
    refresh = false,
    /** The Anthropic workspace ID typed beside a new key; without a new key the saved one is used. */
    workspaceId?: string
  ): Promise<ModelDiscovery> {
    if (!allProviderCatalog.some((p) => p.id === id)) throw new Error('Unsupported provider.');
    if (isLocalAgent(id)) {
      const cacheKey = `${id}:local`;
      if (!refresh && this.cache.has(cacheKey)) {
        return { ...this.cache.get(cacheKey)!, cached: true };
      }
      const result = await discoverLocalAgentModels(id);
      this.cache.set(cacheKey, result);
      return result;
    }
    const resolved = apiKey?.trim()
      ? {
          baseURL:
            this.store.read().providers.find((p) => p.id === id)?.endpoint ??
            allProviderCatalog.find((p) => p.id === id)!.endpoint,
          apiKey: undefined,
          workspaceId,
        }
      : { ...this.resolve(id), ...(workspaceId !== undefined ? { workspaceId } : {}) };
    const target = validateEndpoint(id, endpoint ?? resolved.baseURL);
    const cacheKey = `${id}:${target}:${resolved.workspaceId ?? ''}`;
    if (!refresh && !apiKey && this.cache.has(cacheKey))
      return { ...this.cache.get(cacheKey)!, cached: true };
    const result = await discoverModels(id, target, apiKey?.trim() || resolved.apiKey, id === 'anthropic' ? resolved.workspaceId : undefined);
    if (!apiKey) {
      this.cache.set(cacheKey, result);
      if (id === 'openai' || id === 'google') this.rememberRealtimeModels(id, target, result);
    }
    return result;
  }

  private realtimeModelsFile(): string {
    return path.join(this.store.directory, 'realtime-voice-models.json');
  }

  private loadRealtimeModels(): Partial<Record<'openai' | 'google', RealtimeModelsEntry>> {
    if (this.realtimeModels) return this.realtimeModels;
    const loaded: Partial<Record<'openai' | 'google', RealtimeModelsEntry>> = {};
    try {
      const raw = JSON.parse(fs.readFileSync(this.realtimeModelsFile(), 'utf8')) as Record<string, unknown>;
      for (const provider of ['openai', 'google'] as const) {
        const entry = raw[provider] as Partial<RealtimeModelsEntry> | undefined;
        if (
          entry &&
          typeof entry.endpoint === 'string' &&
          Array.isArray(entry.models) &&
          entry.models.every((m) => typeof m === 'string')
        ) {
          loaded[provider] = { endpoint: entry.endpoint, models: entry.models.slice(0, 50) };
        }
      }
    } catch {
      /* missing or corrupt cache: rediscovered on the next model listing */
    }
    return (this.realtimeModels = loaded);
  }

  /** Persist realtime models discovered on the provider's configured endpoint (other endpoints are probes). */
  private rememberRealtimeModels(id: 'openai' | 'google', target: string, discovery: ModelDiscovery): void {
    if (target !== this.configuredEndpoint(id)) return;
    const models = discovery.voiceModels?.realtime ?? [];
    const all = this.loadRealtimeModels();
    all[id] = { endpoint: target, models: [...models] };
    try {
      fs.mkdirSync(this.store.directory, { recursive: true });
      fs.writeFileSync(this.realtimeModelsFile(), JSON.stringify(all), { mode: 0o600 });
    } catch {
      /* non-fatal: the in-memory copy still serves this run */
    }
  }

  private configuredEndpoint(id: 'openai' | 'google'): string | undefined {
    const endpoint =
      this.store.read().providers.find((p) => p.id === id)?.endpoint ??
      allProviderCatalog.find((p) => p.id === id)?.endpoint;
    if (!endpoint) return undefined;
    try {
      return validateEndpoint(id, endpoint);
    } catch {
      return undefined;
    }
  }

  defaultModel(): string | undefined {
    const settings = this.store.read();
    if (settings.preferences.privateMode) return settings.preferences.privateModel;
    const provider = settings.providers.find((p) => p.id === settings.defaultProvider);
    return provider
      ? `${provider.id === 'compatible' ? 'compatible' : provider.id}:${provider.model}`
      : undefined;
  }

  /** Return cached discovered realtime voice models per provider without triggering network traffic. */
  cachedRealtimeVoiceModels(): Partial<Record<'openai' | 'google', string[]>> {
    // Persisted per provider so Smart Auto resolves the same engine after a restart; an entry
    // discovered on a different endpoint than the one now configured is ignored.
    const out: Partial<Record<'openai' | 'google', string[]>> = {};
    const all = this.loadRealtimeModels();
    for (const provider of ['openai', 'google'] as const) {
      const entry = all[provider];
      if (entry?.models.length && entry.endpoint === this.configuredEndpoint(provider)) out[provider] = [...entry.models];
    }
    return out;
  }

  agentConfig(projectRoot: string) {
    return desktopAgentConfig(this.read(), projectRoot);
  }

  savePreferences(input: PreferencesInput, prepare?: PrepareActivation): SettingsSnapshot {
    const settings = this.store.read();
    if (settings.revision !== input.revision)
      throw new Error('Settings changed. Reload before saving.');
    const preferences = preferencesSchema.parse({
      ...input,
      proxyPasswordId: settings.preferences.proxyPasswordId,
      marketApiKeyId: settings.preferences.marketApiKeyId,
      voiceGroqKeyId: settings.preferences.voiceGroqKeyId,
    });
    if (preferences.privateMode) {
      const provider = privateModelProvider({ ...preferences, providers: settings.providers });
      if (!provider) throw new Error('Private mode requires its configured local model. Turn private mode off before removing or disabling that model.');
      // Only enabling private mode or changing its model needs a fresh probe; other saves must work while the server is stopped.
      if (this.privateModeNeedsVerification(input)) {
        const key = privateVerificationKey(preferences.privateModel, provider.endpoint);
        const verified = this.privateVerifications.get(key);
        if (!verified || verified.revision !== settings.revision || Date.now() - verified.checkedAt > 30_000) {
          throw new Error('Verify that the configured local model is installed and running before enabling or saving private mode.');
        }
        this.privateVerifications.delete(key);
      }
    }
    const marketKey = this.nextMarketApiKey(settings.preferences, preferences, input);
    const groqKey = nextSpeechKey(input.groqSpeechKey, input.removeGroqSpeechKey);
    if (preferences.vmReleaseUrl && new URL(preferences.vmReleaseUrl).protocol !== 'https:')
      throw new Error('VM image release URL must use HTTPS.');

    const previous = savedProxies(settings);
    let catalog = settings.browserProxies;
    const newIds: string[] = [];
    const storeSecret = (value: string) => {
      const id = this.credentials.put(value, false);
      newIds.push(id);
      return id;
    };
    try {
      if (input.browserProxies !== undefined) {
        catalog = updateProxies(previous, input.browserProxies, storeSecret);
      } else if (!catalog && (
        preferences.proxyUrl !== settings.preferences.proxyUrl ||
        preferences.proxyUsername !== settings.preferences.proxyUsername ||
        preferences.proxyBypass !== settings.preferences.proxyBypass ||
        input.proxyPassword || input.removeProxyPassword
      )) {
        // Accept an edit from the older single-proxy settings form.
        if (!preferences.proxyUrl && (preferences.proxyUsername || preferences.proxyBypass || input.proxyPassword))
          throw new Error('Enter a proxy URL before setting authentication or bypass rules.');
        const legacy = savedProxies({ ...settings, preferences });
        catalog = updateProxies(previous, {
          activeId: legacy.activeId,
          profiles: legacy.profiles.map(profile => ({
            ...profile, password: input.proxyPassword, removePassword: input.removeProxyPassword,
          })),
        }, storeSecret);
      }
      if (catalog) {
        preferences.proxyUrl = preferences.proxyUsername = preferences.proxyBypass = '';
        preferences.proxyPasswordId = undefined;
      }
      if (marketKey.action === 'clear') preferences.marketApiKeyId = undefined;
      else if (marketKey.action === 'replace') preferences.marketApiKeyId = storeSecret(marketKey.value);
      if (groqKey.action === 'clear') preferences.voiceGroqKeyId = undefined;
      else if (groqKey.action === 'replace') preferences.voiceGroqKeyId = storeSecret(groqKey.value);
      this.commit({ ...settings, preferences, browserProxies: catalog }, prepare);
    } catch (error) {
      for (const id of newIds) this.removeCredential(id);
      throw error;
    }
    if (catalog) {
      const retained = new Set(catalog.profiles.map(profile => profile.passwordId));
      for (const { passwordId } of previous.profiles) {
        if (passwordId && !retained.has(passwordId)) this.removeCredential(passwordId);
      }
    }
    if (settings.preferences.marketApiKeyId !== preferences.marketApiKeyId) {
      this.removeCredential(settings.preferences.marketApiKeyId);
    }
    if (settings.preferences.voiceGroqKeyId !== preferences.voiceGroqKeyId) {
      this.removeCredential(settings.preferences.voiceGroqKeyId);
    }
    return this.snapshot();
  }

  /** Enabling private mode, or switching its model, must be backed by a fresh probe of the local server. */
  privateModeNeedsVerification(input: Pick<PreferencesInput, 'privateMode' | 'privateModel'>): boolean {
    return privateModeNeedsProbe(this.store.read().preferences, input);
  }

  /** Probe the local server and remember the result for this settings revision, model and endpoint. */
  async verifyPrivateModel(model: string): Promise<PrivateModeReadiness> {
    const settings = this.store.read();
    const config = { ...settings.preferences, privateModel: model, providers: settings.providers };
    const provider = privateModelProvider(config);
    const key = provider ? privateVerificationKey(model, provider.endpoint) : undefined;
    if (key) this.privateVerifications.delete(key);
    const apiKey = provider ? this.resolve(provider.id as ProviderId).apiKey : undefined;
    const result = await checkPrivateModel(config, fetch, apiKey);
    if (result.ready && key) {
      if (this.privateVerifications.size >= 8) this.privateVerifications.clear();
      this.privateVerifications.set(key, { revision: settings.revision, checkedAt: Date.now() });
    }
    return result;
  }

  /**
   * Decide what happens to the saved market price key. A key belongs to one provider, so
   * switching provider needs a new key, and choosing 'none' forgets it. Validates before any
   * credential is written, so a rejected save leaves the keyring untouched.
   */
  private nextMarketApiKey(
    previous: AppSettings['preferences'],
    next: AppSettings['preferences'],
    input: PreferencesInput
  ): { action: 'keep' | 'clear' } | { action: 'replace'; value: string } {
    const secret = input.marketApiKey?.trim();
    assertKeyShape(secret);
    if (input.removeMarketApiKey || next.marketPriceProvider === 'none') return { action: 'clear' };
    if (secret) return { action: 'replace', value: secret };
    // Other Settings pages save the whole preference set; they must not fail over this key.
    if (previous.marketPriceProvider === next.marketPriceProvider) return { action: 'keep' };
    throw new Error('Enter the API key for the price provider you chose.');
  }

  /** The Groq key saved for speech to text, read on demand by the voice host; undefined when none or locked. */
  groqSpeechKey(): string | undefined {
    try {
      return this.credentials.get(this.read().preferences.voiceGroqKeyId) || undefined;
    } catch {
      return undefined;
    }
  }

  /** Market data settings and the decrypted price key, read on demand by the Finance tools. */
  marketDataConfig(): MarketDataRuntimeConfig {
    const p = this.read().preferences;
    const settings = { enabled: p.marketDataEnabled, priceProvider: p.marketPriceProvider };
    if (!p.marketDataEnabled || p.marketPriceProvider === 'none') return { settings };
    try {
      return { settings, apiKey: this.credentials.get(p.marketApiKeyId) };
    } catch {
      throw new MarketDataError('not_configured', 'The saved market data key could not be unlocked. Check your system keyring, then try again.');
    }
  }

  proxySettings() {
    const catalog = savedProxies(this.read());
    const active = catalog.profiles.find(profile => profile.id === catalog.activeId);
    return active ? {
      url: active.url, username: active.username, bypass: active.bypass,
      password: this.credentials.get(active.passwordId),
    } : {};
  }

  runtimeValue(key: string): string | undefined {
    const p = this.read().preferences;
    const vm = activeVmEnvironment(p);
    const values: Record<string, string> = {
      CODE_INDEX_ENABLED: String(p.codeIndexEnabled),
      DATAHUB_RUN_TIMEOUT_MS: String(p.datahubRunTimeoutMs),
      DATAHUB_HANDOFF_TIMEOUT_MS: String(p.datahubHandoffTimeoutMs),
      VM_KVM_RUNNER: vm.kvmRunner,
      VM_VZ_RUNNER: vm.vzRunner,
      VM_RELEASE_URL: vm.releaseUrl,
      VM_SIGNING_TEAM_ID: vm.signingTeamId,
      VM_PROVIDER: vm.provider,
      VM_DOCKER_IMAGE: vm.image,
      VM_LIMA_INSTANCE: vm.instance,
      VM_ENVIRONMENT: JSON.stringify(vm.environment),
    };
    return values[key] || undefined;
  }
}

export const desktopSettings = new DesktopSettingsService();
