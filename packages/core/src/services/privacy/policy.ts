import { z } from 'zod';

/** Independent channels: a browser or shell exception never grants model/network access to the host. */
export const privacyPreferencesSchema = z.object({
  privateMode: z.boolean().default(false),
  privateModel: z.string().trim().max(240).default(''),
  privateBrowserAccess: z.enum(['blocked', 'sites', 'all']).default('blocked'),
  privateBrowserSites: z.array(z.string().trim().max(253)).max(100).default([])
    .transform(sites => [...new Set(sites.filter(Boolean).map(normalizePrivateSite))]),
  privateShellInternet: z.boolean().default(false),
  /** Lets only the web search and read-URL tools reach the internet; a switch of its own, like the shell one. */
  privateWebTools: z.boolean().default(false),
});

export type PrivacyPreferences = z.infer<typeof privacyPreferencesSchema>;
export interface LocalModelProvider { id: string; endpoint: string; model: string; enabledModels?: readonly string[] }
export interface PrivacyConfiguration extends PrivacyPreferences { providers: readonly LocalModelProvider[] }
export interface PrivateModeReadiness { ready: boolean; model: string; message: string }

/** Exact hosts or explicit wildcard subdomains; never accept URLs, paths or ambiguous suffixes. */
export function normalizePrivateSite(value: string): string {
  const site = value.toLowerCase();
  const wildcard = site.startsWith('*.');
  const target = wildcard ? site.slice(2) : site;
  const match = /^(\[::1\]|[a-z0-9.-]+)(?::([0-9]{1,5}))?$/.exec(target);
  if (!match) throw new Error('Enter website domains such as example.com, *.example.com or localhost:5173, without a URL or path.');
  const [, host, port] = match;
  if (port && (Number(port) < 1 || Number(port) > 65535)) throw new Error('Website ports must be between 1 and 65535.');
  if (host === '[::1]' && !wildcard) return `${host}${port ? `:${Number(port)}` : ''}`;
  if (!host || host.length > 253 || !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host)
    || host.split('.').some(label => !label || label.length > 63 || label.startsWith('-') || label.endsWith('-'))) {
    throw new Error('Enter website domains such as example.com or *.example.com, without a URL or path.');
  }
  return `${wildcard ? '*.' : ''}${host}${port ? `:${Number(port)}` : ''}`;
}

export function isLoopbackHost(host: string): boolean {
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host.toLowerCase());
}

/** Ollama cloud variants may use either a :cloud tag or a -cloud tag suffix. Metadata is checked separately. */
export function isCloudModelName(model: string): boolean { return /(?:[:_-]cloud)(?:$|[:_.-])/i.test(model); }

/** Only local inference providers qualify. A locally installed cloud CLI does not. */
export function localModelEndpoint(provider: Pick<LocalModelProvider, 'id' | 'endpoint'>): URL | undefined {
  if (provider.id !== 'ollama' && provider.id !== 'compatible') return undefined;
  try {
    const url = new URL(provider.endpoint);
    if (!isLoopbackHost(url.hostname) || !['http:', 'https:'].includes(url.protocol)
      || url.username || url.password || url.search || url.hash) return undefined;
    return url;
  } catch { return undefined; }
}

export function privateModelProvider(config: PrivacyConfiguration, modelId = config.privateModel): LocalModelProvider | undefined {
  return config.providers.find(provider => localModelEndpoint(provider)
    && (provider.enabledModels ?? [provider.model]).some(model => `${provider.id}:${model}` === modelId && !isCloudModelName(model)));
}

export function browserUrlAllowed(config: PrivacyPreferences, value: string): boolean {
  if (!config.privateMode) return true;
  try {
    const url = new URL(value);
    if (['about:', 'data:', 'blob:'].includes(url.protocol)) return true;
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol) || url.username || url.password) return false;
    if (config.privateBrowserAccess === 'all') return true;
    if (config.privateBrowserAccess !== 'sites') return false;
    const host = url.hostname.toLowerCase();
    const port = url.port || (['https:', 'wss:'].includes(url.protocol) ? '443' : '80');
    return config.privateBrowserSites.some(site => {
      const match = /^(\*\.)?(\[::1\]|[a-z0-9.-]+)(?::([0-9]+))?$/.exec(site);
      if (!match || (match[3] && match[3] !== port)) return false;
      return match[1] ? host.endsWith(`.${match[2]}`) && host !== match[2] : host === match[2];
    });
  } catch { return false; }
}

/**
 * Whether saving needs a fresh probe of the local model server: only when private mode is being
 * turned on or its model switched. Unrelated saves must work while the server is stopped.
 * The one rule behind the host's save check and the Settings page's Save button.
 */
export function privateModeNeedsProbe(saved: Pick<PrivacyPreferences, 'privateMode' | 'privateModel'>, next: Pick<PrivacyPreferences, 'privateMode' | 'privateModel'>): boolean {
  return next.privateMode && (!saved.privateMode || saved.privateModel !== next.privateModel);
}

export function privacyStatus(config: PrivacyPreferences): string {
  return !config.privateMode ? '' : config.privateBrowserAccess === 'blocked' && !config.privateShellInternet && !config.privateWebTools
    ? 'Private · Offline' : 'Private · Internet exceptions';
}
