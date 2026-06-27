import type { AgentMode } from '../../types/agent.js';
import { isLocalAgent, providerIds, type ProviderId } from '../settings/types.js';
import type {
  CrewCharacterId,
  ResolvedDictationBackend,
  ResolvedTtsBackend,
  VoiceCallEnginePreference,
  VoiceCallResolution,
  VoiceDictationBackend,
  VoicePreferencesSubset,
  VoiceTtsBackend,
} from './types.js';

/** Default OpenAI Realtime API voice model. */
export const DEFAULT_OPENAI_REALTIME_MODEL = 'gpt-realtime';

/** Default Google Gemini Live API native-audio model (bidiGenerateContent). */
export const DEFAULT_GEMINI_LIVE_MODEL = 'gemini-2.5-flash-native-audio-preview-12-2025';

/** Default OpenAI transcription & TTS models. */
export const DEFAULT_OPENAI_STT_MODEL = 'gpt-4o-mini-transcribe';
export const FALLBACK_OPENAI_STT_MODEL = 'whisper-1';
export const DEFAULT_OPENAI_TTS_MODEL = 'gpt-4o-mini-tts';
export const FALLBACK_OPENAI_TTS_MODEL = 'tts-1';

/** Default Gemini model used for short dictation transcription clips. */
export const DEFAULT_GEMINI_STT_MODEL = 'gemini-2.5-flash';

/** Modes that expose the Interactive Call button directly in the workspace composer. */
const CALL_ENABLED_MODES: ReadonlySet<AgentMode> = new Set([
  'chat',
  'cowork',
  'build',
  'design',
  'diagram',
]);

/**
 * Whether Interactive Call Mode is enabled in the given FlexCrew agent mode.
 * Dictation ("Type while speaking") is available everywhere; Finance & DataHub stay
 * dictation-only in v1 to preserve strict saved-revision snapshots and browser handoffs.
 */
export function isCallSupportedForMode(mode: AgentMode | string | undefined): boolean {
  // Unknown or missing modes fail closed: the call button only appears where it was vetted.
  if (!mode) return false;
  return CALL_ENABLED_MODES.has(mode as AgentMode);
}

/** Legacy provider prefixes accepted in stored model identifiers. */
const PROVIDER_ALIASES: Readonly<Record<string, ProviderId>> = { google_genai: 'google' };

function toKnownProvider(raw: string): ProviderId | null {
  const lower = raw.toLowerCase();
  const aliased = PROVIDER_ALIASES[lower];
  if (aliased) return aliased;
  return (providerIds as readonly string[]).includes(lower) ? (lower as ProviderId) : null;
}

/**
 * Parse a `provider:model` identifier into normalized provider + model name.
 *
 * `provider` is null when the prefix is missing or not a known provider id. Callers
 * must treat that as "not realtime-capable" rather than guessing a provider, so Smart
 * Auto never silently routes an unrecognised model to OpenAI.
 */
export function parseVoiceModelId(modelString: string): { provider: ProviderId | null; name: string } {
  const trimmed = modelString.trim();
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx === -1) return { provider: null, name: trimmed };
  const provider = toKnownProvider(trimmed.slice(0, colonIdx));
  // Unknown prefix: keep the whole string as the name (it may be e.g. an Ollama `model:tag`).
  if (!provider) return { provider: null, name: trimmed };
  return { provider, name: trimmed.slice(colonIdx + 1).trim() };
}

/**
 * Determine whether a provider + model supports multimodal vision inputs (camera / screen frames).
 */
export function supportsVisionModel(provider: ProviderId, modelName: string): boolean {
  const lower = modelName.toLowerCase();
  if (provider === 'google') return true;
  if (provider === 'anthropic') {
    return /claude-(?:3|4|5|opus|sonnet|haiku|fable)/i.test(lower);
  }
  if (provider === 'openai') {
    if (/(^o1-mini|^o3-mini|^gpt-3\.5|embedding|whisper|tts)/i.test(lower)) return false;
    return /(gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|gpt-realtime|o1|o3|o4|vision|chatgpt-4o)/i.test(lower);
  }
  if (provider === 'ollama') {
    return /(llava|bakllava|minicpm-v|vision|vl\b|-vl|gemma3|gemma-3|pixtral|moondream|qwen2\.5vl|qwen3-vl|mistral-small3\.1|llama4)/i.test(lower);
  }
  if (provider === 'compatible') {
    return /(4o|4\.1|gpt-5|gemini|claude|vision|vl\b|-vl|llava|pixtral|gemma-?3|qwen.*vl)/i.test(lower);
  }
  if (isLocalAgent(provider)) {
    return provider === 'codex-cli' || provider === 'claude-cli';
  }
  return false;
}

/**
 * Whether a native realtime voice model accepts image frames (camera / screen share).
 * Gemini Live models accept video frames; on OpenAI only the GA `gpt-realtime` family
 * accepts image input (the `gpt-4o*-realtime-preview` models are audio/text only).
 */
export function realtimeModelSupportsVision(provider: 'openai' | 'google', modelName: string): boolean {
  if (provider === 'google') return true;
  return /^gpt-realtime(?:$|[-_.])/i.test(modelName.trim().replace(/^models\//, ''));
}

/** Whether a model identifier represents a native realtime speech-to-speech model. */
export function isRealtimeVoiceModel(provider: ProviderId, modelName: string): boolean {
  const lower = modelName.toLowerCase();
  if (provider === 'openai') return /realtime/i.test(lower);
  if (provider === 'google') return /(native-audio|live)/i.test(lower);
  return false;
}

/** Return the default native Realtime model ID for OpenAI or Google. */
export function defaultRealtimeModelFor(
  provider: 'openai' | 'google',
  discovered?: Partial<Record<'openai' | 'google', string[]>>
): string {
  const list = discovered?.[provider] ?? [];
  if (provider === 'openai') {
    return (
      list.find((id) => /^gpt-realtime$/i.test(id)) ??
      list.find((id) => /gpt-realtime/i.test(id)) ??
      list.find((id) => /realtime/i.test(id)) ??
      DEFAULT_OPENAI_REALTIME_MODEL
    );
  }
  return (
    list.find((id) => /native-audio/i.test(id)) ??
    list.find((id) => /live/i.test(id)) ??
    DEFAULT_GEMINI_LIVE_MODEL
  );
}

/** Friendly short display name for a model pill in the Call header. */
export function shortModelLabel(modelString: string): string {
  const { name } = parseVoiceModelId(modelString);
  return name.replace(/^models\//, '');
}

export interface ResolveCallInput {
  activeModel: string;
  configuredProviders: ReadonlySet<ProviderId>;
  preferences: Pick<
    VoicePreferencesSubset,
    'voiceCallEngine' | 'voicePinnedProvider' | 'voiceRealtimeModel'
  >;
  discoveredRealtimeModels?: Partial<Record<'openai' | 'google', string[]>>;
  /** Optional explicit per-call override (never mutates settings or ModelPicker). */
  sessionOverride?: { engine: 'cascade' } | { engine: 'native-realtime'; provider: 'openai' | 'google' };
}

/**
 * Resolve which Interactive Call engine to run for the current session without ever
 * mutating the user's selected chat model.
 */
export function resolveVoiceCallEngine(input: ResolveCallInput): VoiceCallResolution {
  const { provider, name } = parseVoiceModelId(input.activeModel);
  const realtimeProviders: Array<'openai' | 'google'> = [];
  if (input.configuredProviders.has('openai')) realtimeProviders.push('openai');
  if (input.configuredProviders.has('google')) realtimeProviders.push('google');

  const makeRealtime = (
    targetProvider: 'openai' | 'google',
    reason: string,
    customModel?: string
  ): VoiceCallResolution => {
    const voiceModel =
      customModel?.trim() || defaultRealtimeModelFor(targetProvider, input.discoveredRealtimeModels);
    const engine = targetProvider === 'openai' ? 'openai-realtime' : 'gemini-live';
    const badgeLabel =
      targetProvider === 'openai'
        ? `Live · ${voiceModel}`
        : `Gemini Live · ${voiceModel}`;
    return {
      engine,
      provider: targetProvider,
      chatModel: input.activeModel,
      voiceModel,
      badgeLabel,
      reason,
      supportsRealtime: true,
      supportsVision: realtimeModelSupportsVision(targetProvider, voiceModel),
      canOfferRealtimeUpgrade: false,
      realtimeUpgradeProviders: realtimeProviders,
    };
  };

  // Unknown providers stay on Cascade; 'compatible' is the closest generic bucket for labels.
  const cascadeProvider: ProviderId = provider ?? 'compatible';
  const makeCascade = (reason: string): VoiceCallResolution => ({
    engine: 'cascade',
    provider: cascadeProvider,
    chatModel: input.activeModel,
    voiceModel: input.activeModel,
    badgeLabel: `Voice · ${shortModelLabel(input.activeModel)}`,
    reason,
    supportsRealtime: false,
    supportsVision: provider ? supportsVisionModel(provider, name) : false,
    canOfferRealtimeUpgrade: realtimeProviders.length > 0,
    realtimeUpgradeProviders: realtimeProviders,
  });

  // 1. Explicit call-scoped override chosen in the Call UI
  if (input.sessionOverride) {
    if (input.sessionOverride.engine === 'cascade') {
      return makeCascade('Using your exact selected model for this call.');
    }
    const target = input.sessionOverride.provider;
    if (input.configuredProviders.has(target)) {
      const pinnedMatch =
        input.preferences.voicePinnedProvider === target ? input.preferences.voiceRealtimeModel : '';
      return makeRealtime(
        target,
        `Switched this call to ${target === 'openai' ? 'OpenAI Realtime' : 'Gemini Live'} (chat model unchanged).`,
        pinnedMatch
      );
    }
  }

  const pref: VoiceCallEnginePreference = input.preferences.voiceCallEngine;

  // 2. Always Cascade preference
  if (pref === 'cascade') {
    return makeCascade('Always-selected-model mode (Cascade) is enabled in Voice settings.');
  }

  // 3. Pinned Live Voice preference
  if (pref === 'pinned') {
    const pinned = input.preferences.voicePinnedProvider;
    if (input.configuredProviders.has(pinned)) {
      return makeRealtime(
        pinned,
        `Using pinned ${pinned === 'openai' ? 'OpenAI Realtime' : 'Gemini Live'} voice model.`,
        input.preferences.voiceRealtimeModel
      );
    }
    return makeCascade(
      `Pinned ${pinned} provider is not configured; falling back to Cascade with your selected model.`
    );
  }

  // 4. Smart Auto (default): same-provider Native Realtime for OpenAI/Google, Cascade for everything else
  if (provider === 'openai' && input.configuredProviders.has('openai')) {
    const modelOverride = isRealtimeVoiceModel('openai', name)
      ? name
      : input.preferences.voicePinnedProvider === 'openai'
        ? input.preferences.voiceRealtimeModel
        : '';
    return makeRealtime(
      'openai',
      'Smart Auto matched your OpenAI provider with OpenAI Realtime WebRTC.',
      modelOverride
    );
  }

  if (provider === 'google' && input.configuredProviders.has('google')) {
    const modelOverride = isRealtimeVoiceModel('google', name)
      ? name
      : input.preferences.voicePinnedProvider === 'google'
        ? input.preferences.voiceRealtimeModel
        : '';
    return makeRealtime(
      'google',
      'Smart Auto matched your Google Gemini provider with Gemini Live.',
      modelOverride
    );
  }

  return makeCascade(
    `Keeping your selected ${provider ?? 'unrecognised'} model via Cascade Voice (no silent provider switch).`
  );
}

/** Map an active FlexCrew workspace mode to its matching Crew character when mode-aware Crew is enabled. */
export function crewCharacterForMode(mode: AgentMode | string | undefined): CrewCharacterId {
  switch (mode) {
    case 'build':
      return 'bolt';
    case 'cowork':
      return 'hoot';
    case 'design':
    case 'diagram':
      return 'sprout';
    default:
      return 'spark';
  }
}

/**
 * Resolve the Speech-to-Text backend for dictation & Cascade calls.
 * Supports local offline STT so Claude and Ollama work cleanly with zero cloud STT keys.
 */
export function resolveDictationBackend(input: {
  /** Provider of the active chat model; null/undefined when unknown. */
  activeProvider: ProviderId | null | undefined;
  configuredProviders: ReadonlySet<ProviderId>;
  preference: VoiceDictationBackend;
  localSttAvailable?: boolean;
}): ResolvedDictationBackend {
  const { activeProvider, configuredProviders, preference, localSttAvailable = false } = input;
  // Explicit choices are honoured exactly or reported unusable ('none'); never silently
  // fall through to a different (possibly cloud) provider the user did not pick.
  switch (preference) {
    case 'browser':
      return 'browser';
    case 'local':
      return localSttAvailable ? 'local' : 'none';
    case 'openai':
    case 'compatible':
      return configuredProviders.has(preference) ? preference : 'none';
    case 'gemini':
      return configuredProviders.has('google') ? 'gemini' : 'none';
    case 'auto':
      break;
  }

  // Prefer local offline Whisper when downloaded so dictation & Cascade calls run 100% free & private by default!
  if (localSttAvailable) return 'local';
  if (activeProvider === 'openai' && configuredProviders.has('openai')) return 'openai';
  if (activeProvider === 'google' && configuredProviders.has('google')) return 'gemini';
  if (activeProvider === 'compatible' && configuredProviders.has('compatible')) return 'compatible';

  if (configuredProviders.has('openai')) return 'openai';
  if (configuredProviders.has('google')) return 'gemini';
  if (configuredProviders.has('compatible')) return 'compatible';
  return 'browser';
}

/**
 * Resolve the Text-to-Speech backend for Cascade voice replies.
 * Prefers local Kokoro neural TTS when installed for offline/Ollama setups or when no cloud TTS key exists.
 */
export function resolveTtsBackend(input: {
  /** Provider of the active chat model; null/undefined when unknown. */
  activeProvider: ProviderId | null | undefined;
  configuredProviders: ReadonlySet<ProviderId>;
  preference: VoiceTtsBackend;
  localTtsAvailable?: boolean;
}): ResolvedTtsBackend {
  const { activeProvider, configuredProviders, preference, localTtsAvailable = false } = input;
  // Same contract as dictation: explicit choices resolve exactly or to 'none'.
  switch (preference) {
    case 'system':
      return 'system';
    case 'local':
      return localTtsAvailable ? 'local' : 'none';
    case 'openai':
    case 'compatible':
      return configuredProviders.has(preference) ? preference : 'none';
    case 'auto':
      break;
  }

  // Prefer local Kokoro neural TTS when downloaded so Cascade voice replies run 100% free & offline by default!
  if (localTtsAvailable) return 'local';
  if (activeProvider === 'openai' && configuredProviders.has('openai')) return 'openai';
  if (activeProvider === 'compatible' && configuredProviders.has('compatible')) return 'compatible';
  if (configuredProviders.has('openai')) return 'openai';
  return 'system';
}
