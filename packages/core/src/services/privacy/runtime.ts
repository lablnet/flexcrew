import { privacyPreferencesSchema, privateModelProvider, localModelEndpoint, type PrivacyConfiguration } from './policy.js';

let configuration: PrivacyConfiguration = { ...privacyPreferencesSchema.parse({}), providers: [] };

/** The host installs a validated snapshot before starting any work, and replaces it on settings commits. */
export function configurePrivacy(next: PrivacyConfiguration): void {
  configuration = { ...privacyPreferencesSchema.parse(next), providers: next.providers.map(provider => ({ ...provider, enabledModels: provider.enabledModels && [...provider.enabledModels] })) };
  Object.freeze(configuration.privateBrowserSites);
  for (const provider of configuration.providers) { if (provider.enabledModels) Object.freeze(provider.enabledModels); Object.freeze(provider); }
  Object.freeze(configuration.providers);
  Object.freeze(configuration);
}

export function privacyConfiguration(): PrivacyConfiguration { return configuration; }

export function assertPrivateCapability(capability: string): void {
  if (configuration.privateMode) throw new Error(`${capability} is unavailable in private mode because its network access cannot be enforced.`);
}

/** Check at execution time as well as construction, so retained models cannot bypass a policy change. */
export function assertPrivateModel(modelId: string, endpoint?: string): void {
  if (!configuration.privateMode) return;
  const provider = privateModelProvider(configuration, modelId);
  let endpointMatches = true;
  if (endpoint !== undefined) {
    try {
      endpointMatches = localModelEndpoint(provider!)?.href === new URL(endpoint).href;
    } catch {
      endpointMatches = false;
    }
  }
  if (!provider || modelId !== configuration.privateModel || !endpointMatches) {
    throw new Error('Private mode only allows the verified local model selected in Settings → Privacy.');
  }
}

/** Host network traffic is limited to the explicitly configured inference server, regardless of internet exceptions. */
export function privateHostAddressAllowed(host: string, port: number): boolean {
  const provider = privateModelProvider(configuration);
  const endpoint = provider && localModelEndpoint(provider);
  if (!endpoint) return false;
  const normalize = (value: string) => {
    const lowered = value.toLowerCase();
    return ['localhost', '127.0.0.1'].includes(lowered) ? '127.0.0.1' : lowered.replace(/^\[|\]$/g, '');
  };
  return normalize(host) === normalize(endpoint.hostname) && port === Number(endpoint.port || (endpoint.protocol === 'https:' ? 443 : 80));
}

/** Tools that reach the internet return this instead of failing obscurely, so the model can tell the user the real reason. */
export function privateModeNetworkNotice(capability: string): string | undefined {
  return configuration.privateMode && !configuration.privateWebTools
    ? `[BLOCKED] ${capability} is unavailable because private mode is on: FlexCrew only talks to the local model. Tell the user to turn on "Allow web tools" in Settings → Privacy (or turn private mode off by clicking "Private" in the left rail) to use it.`
    : undefined;
}
