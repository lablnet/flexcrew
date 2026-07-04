import { isLocalAgent, providerIds, type ProviderId } from '../settings/types.js';

/**
 * Voice model catalog: default provider models for live voice, speech-to-text and text-to-speech,
 * plus the rules for reading `provider:model` ids and what a model can do (vision, realtime audio).
 */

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
