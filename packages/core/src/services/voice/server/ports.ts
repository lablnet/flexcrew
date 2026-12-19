import type { DesktopPreferences } from '../../settings/preferences.js';
import type { ProviderId } from '../../settings/types.js';
import type { OfflineWhisperModelId } from '../offlineModels.js';

/**
 * Ports the host-side voice services depend on. A host (the Electron main process today, a web
 * server later) implements them; the services never read settings, credentials or the agent
 * directly, so they run unchanged wherever API keys are kept server-side.
 */

/** Credentials for one provider, resolved by the host. `apiKey` never leaves the host process. */
export interface VoiceProviderCredentials {
  readonly apiKey?: string;
  readonly baseURL: string;
}

/** The voice preferences the services read. */
export type VoicePreferences = Pick<
  DesktopPreferences,
  | 'voicePreset'
  | 'voiceSpeechRate'
  | 'voiceDictationBackend'
  | 'voiceWhisperServerUrl'
  | 'voiceDictationLanguage'
  | 'voiceTtsBackend'
  | 'voiceOfflineSttModel'
>;

/** Read-only view of the host's settings for voice. Every call reads the current values. */
export interface VoiceSettingsPort {
  credentials(provider: ProviderId): VoiceProviderCredentials;
  preferences(): VoicePreferences;
  /** Provider of the default chat model, used when a request names none. */
  defaultProvider(): ProviderId | undefined;
  /** Providers usable for voice right now (a key saved, or a key-less local/compatible endpoint). */
  configuredProviders(): ReadonlySet<ProviderId>;
  /** The chat model saved for a provider, if any. */
  savedModel(provider: ProviderId): string | undefined;
  /** A key saved for one speech service only (not a chat provider); undefined when none is saved. */
  speechServiceKey?(service: 'groq'): string | undefined;
}

/**
 * Offline ONNX speech (Whisper speech-to-text, Kokoro voice), run by the host in an isolated
 * worker. Models are downloaded and verified by `offlineModelDownloader` / `offlineModelStore`.
 */
export interface OfflineSpeechEngine {
  isKokoroInstalled(): boolean;
  synthesize(text: string, voice: string | undefined, speed: number): Promise<{ audioBase64?: string; mimeType?: string }>;
  transcribe(wavBytes: Buffer, modelId: OfflineWhisperModelId, language?: string): Promise<string>;
}

/** What every host-side voice service is given. */
export interface VoiceServiceDeps {
  settings: VoiceSettingsPort;
  /** Offline ONNX engine; a host without the worker passes `null` and offline models are not used. */
  offline: OfflineSpeechEngine | null;
}
