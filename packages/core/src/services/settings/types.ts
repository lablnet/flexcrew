import { storedBrowserProxies, type BrowserProxyList } from './browserProxies.js';
import { z } from 'zod';
import { preferencesSchema, type DesktopPreferences, type PreferenceSecretIds } from './preferences.js';

export const localAgentIds = ['codex-cli', 'claude-cli', 'cursor-cli', 'antigravity-cli', 'grok-cli'] as const;
export type LocalAgentId = typeof localAgentIds[number];
export function isLocalAgent(id: string): id is LocalAgentId {
  return localAgentIds.some(value => value === id);
}
export function localAgentSupportsTools(id: string): boolean {
  return id === 'codex-cli' || id === 'claude-cli';
}
export const providerIds = ['openai', 'anthropic', 'google', 'ollama', 'compatible', ...localAgentIds] as const;
export type ProviderId = typeof providerIds[number];

export const providerCatalog = [
  { id: 'openai', name: 'OpenAI', endpoint: 'https://api.openai.com/v1' },
  { id: 'anthropic', name: 'Anthropic', endpoint: 'https://api.anthropic.com/v1' },
  { id: 'google', name: 'Google Gemini', endpoint: 'https://generativelanguage.googleapis.com/v1beta' },
  { id: 'ollama', name: 'Ollama', endpoint: 'http://localhost:11434' },
  { id: 'compatible', name: 'OpenAI-compatible', endpoint: 'http://localhost:1234/v1' },
] as const;

export const localAgentCatalog = [
  { id: 'codex-cli', name: 'Codex CLI', endpoint: 'local://codex-cli', command: 'codex', images: true },
  { id: 'claude-cli', name: 'Claude Code', endpoint: 'local://claude-cli', command: 'claude', images: true },
  { id: 'cursor-cli', name: 'Cursor Agent', endpoint: 'local://cursor-cli', command: 'agent', images: false },
  { id: 'antigravity-cli', name: 'Antigravity CLI', endpoint: 'local://antigravity-cli', command: 'agy', images: false },
  { id: 'grok-cli', name: 'Grok Build', endpoint: 'local://grok-cli', command: 'grok', images: false },
] as const;
export const allProviderCatalog = [...providerCatalog, ...localAgentCatalog];
export function providerNeedsKey(id: ProviderId): boolean {
  return id !== 'ollama' && id !== 'compatible' && !isLocalAgent(id);
}

/** Credentials are opaque references; secret values never enter the settings document. */
export const providerSettingsSchema = z.object({
  id: z.enum(providerIds),
  model: z.string().trim().min(1).max(200),
  endpoint: z.string().url().max(2048),
  credentialId: z.string().uuid().optional(),
  enabledModels: z.array(z.string().trim().min(1).max(200)).max(10000).optional(),
  modelNames: z.record(z.string(), z.string()).optional(),
  modelContextWindows: z.record(z.string(), z.number().int().positive().max(100_000_000)).optional(),
  workspaceId: z.string().max(200).optional(),
});
export type ProviderSettings = z.infer<typeof providerSettingsSchema>;
export const settingsSchema = z.object({
  version: z.literal(1),
  browserProxies: storedBrowserProxies.optional(),
  revision: z.number().int().nonnegative(),
  defaultProvider: z.enum(providerIds).optional(),
  providers: z.array(providerSettingsSchema).max(providerIds.length),
  disabledPlugins: z.array(z.string()).default([]),
  pluginDirs: z.array(z.string()).default([]),
  preferences: preferencesSchema.default(() => preferencesSchema.parse({})),
});
export type AppSettings = z.infer<typeof settingsSchema>;
export interface ModelOption { id: string; name: string; contextWindow?: number }
export interface VoiceModelDiscovery { realtime: string[]; stt: string[]; tts: string[] }
export interface ModelDiscovery { models: ModelOption[]; fetchedAt: string; cached: boolean; voiceModels?: VoiceModelDiscovery }
export interface ProviderInput {
  id: ProviderId;
  model: string;
  endpoint: string;
  apiKey?: string;
  removeKey?: boolean;
  sessionOnly?: boolean;
  makeDefault?: boolean;
  revision: number;
  enabledModels?: string[];
  modelNames?: Record<string, string>;
  modelContextWindows?: Record<string, number>;
  workspaceId?: string;
}
export interface SettingsSnapshot {
  revision: number;
  defaultProvider?: ProviderId;
  providers: Array<Omit<ProviderSettings, 'credentialId'> & {
    hasKey: boolean; source: 'saved' | 'session';
  }>;
  needsSetup: boolean;
  secureStorage: boolean;
  /**
   * The saved-keys file exists but cannot be unlocked (it was encrypted by another install), so no
   * key can be saved until it is moved aside with "Start fresh". Absent means false.
   */
  credentialsLocked?: boolean;
  storagePath: string;
  preferences: Omit<DesktopPreferences, PreferenceSecretIds>;
  hasProxyPassword: boolean;
  browserProxies?: BrowserProxyList;
  /** A market price provider key is saved (the key itself never leaves the host). */
  hasMarketApiKey: boolean;
  /** A Groq key for speech to text is saved (the key itself never leaves the host). */
  hasGroqSpeechKey: boolean;
}
