import type {
  MediaPermissionStatus,
  VoiceCapabilitiesSummary,
  VoiceDictationBackend,
  VoiceTtsBackend,
} from '../../../../shared/types/voice.js';
import { VOICE_PRESET_OPTIONS } from './crewRoster.js';
import { loopbackUrlProblem } from '@flexcrew/core/services/voice/loopbackUrl.js';

/**
 * Plain-language copy and pure view logic for Settings → Voice. Written for people who don't know
 * what STT/TTS/realtime mean; technical names appear only inside "Advanced".
 */

/** A labelled choice with a one-line explanation. */
export interface ExplainedOption<T extends string> {
  value: T;
  label: string;
  description: string;
  /** Why this choice can't work right now (missing key or download). Unset when it's usable. */
  unavailableReason?: string;
}

/** Explanation for the currently selected option, if any; says what's missing when it can't work. */
export function optionDescription<T extends string>(options: ReadonlyArray<ExplainedOption<T>>, value: T): string | undefined {
  const option = options.find((o) => o.value === value);
  if (!option) return undefined;
  return option.unavailableReason ? `${option.unavailableReason}. ${option.description}` : option.description;
}

/** Dropdown label for an option, noting what's missing when it can't be used yet. */
export function optionLabel(option: Pick<ExplainedOption<string>, 'label' | 'unavailableReason'>): string {
  const reason = option.unavailableReason;
  // Lowercase only the first letter so names like "OpenAI" keep their casing.
  return reason ? `${option.label} (${reason.charAt(0).toLowerCase()}${reason.slice(1)})` : option.label;
}

/** What voice can use right now. Mirrors the host's `getConfiguredProviders` rule. */
export interface VoiceAvailability {
  openai: boolean;
  google: boolean;
  compatible: boolean;
  offlineStt: boolean;
  offlineTts: boolean;
}

export type VoiceRequirement = keyof VoiceAvailability;

const REQUIREMENT_REASON: Record<VoiceRequirement, string> = {
  openai: 'Needs an OpenAI API key',
  google: 'Needs a Google API key',
  compatible: 'Set up a custom server under Models & providers first',
  offlineStt: 'Download Whisper below first',
  offlineTts: 'Download the offline voice (Kokoro) below first',
};

/** Short suffix for voice-preset group headings whose service isn't usable. */
const PRESET_GROUP_REASON: Partial<Record<VoiceRequirement, string>> = {
  openai: 'needs an OpenAI key',
  google: 'needs a Google key',
  offlineTts: 'download it first',
};

/**
 * Work out which voice services can run from the saved providers and the host's capability report.
 * Offline availability is assumed until the report arrives so options don't flicker to disabled.
 */
export function voiceAvailability(
  providers: ReadonlyArray<{ id: string; hasKey: boolean }>,
  caps: Pick<VoiceCapabilitiesSummary, 'localStt' | 'localTts'> | null
): VoiceAvailability {
  const has = (id: string) => providers.some((p) => p.id === id && (p.hasKey || id === 'compatible'));
  return {
    openai: has('openai'),
    google: has('google'),
    compatible: has('compatible'),
    offlineStt: caps ? !!caps.localStt?.available : true,
    offlineTts: caps ? !!caps.localTts?.available : true,
  };
}

/** Attach `unavailableReason` to options whose requirement isn't met. */
export function withAvailability<T extends string>(
  options: ReadonlyArray<ExplainedOption<T>>,
  requirements: Partial<Record<T, VoiceRequirement>>,
  availability: VoiceAvailability
): Array<ExplainedOption<T>> {
  return options.map((option) => {
    const need = requirements[option.value];
    return need && !availability[need] ? { ...option, unavailableReason: REQUIREMENT_REASON[need] } : { ...option };
  });
}

/** Voice settings choices annotated with what's missing for each, ready to render. */
export function voiceChoices(availability: VoiceAvailability) {
  const anyLive = availability.openai || availability.google;
  return {
    callEngines: withAvailability(CALL_ENGINE_CHOICES, {}, availability).map((option) =>
      option.value === 'pinned' && !anyLive ? { ...option, unavailableReason: 'Needs an OpenAI or Google API key' } : option
    ),
    liveProviders: withAvailability(LIVE_PROVIDER_CHOICES, { openai: 'openai', google: 'google' }, availability),
    dictationBackends: withAvailability(
      DICTATION_BACKEND_OPTIONS,
      { local: 'offlineStt', openai: 'openai', gemini: 'google', compatible: 'compatible' },
      availability
    ),
    ttsBackends: withAvailability(TTS_BACKEND_OPTIONS, { local: 'offlineTts', openai: 'openai', compatible: 'compatible' }, availability),
    presetGroups: voicePresetGroups().map((group) => {
      const need: VoiceRequirement = group.group.startsWith('Offline') ? 'offlineTts' : group.group.startsWith('OpenAI') ? 'openai' : 'google';
      return availability[need] ? group : { ...group, group: `${group.group} (${PRESET_GROUP_REASON[need]})` };
    }),
  };
}

/** Copy for the "call summary when you hang up" switch in the Voice calls card. */
export const CALL_SUMMARY_SETTING = {
  label: 'Add a summary to the chat when a call ends',
  description:
    'After you hang up, FlexCrew writes a short note in the chat: what you talked about, any decisions, and follow-up tasks. Very short calls are skipped.',
} as const;

/** Copy for the "say when other chats finish" switch in the Voice calls card. */
export const CHAT_ANNOUNCE_SETTING = {
  label: 'Tell me during a call when other chats finish',
  description:
    'While you talk, FlexCrew says in one short sentence when another chat finishes or needs your answer. It only tells you: approvals are still decided in the app.',
} as const;

export type CallEngineChoice ='auto' | 'cascade' | 'pinned';

export const CALL_ENGINE_CHOICES: ReadonlyArray<ExplainedOption<CallEngineChoice>> = [
  {
    value: 'auto',
    label: 'Automatic (recommended)',
    description:
      'Uses a fast live voice when your chat model offers one (OpenAI or Gemini). Otherwise your chat model listens and answers out loud.',
  },
  {
    value: 'cascade',
    label: 'Always use my chat model',
    description:
      'Every call uses the model you picked in the chat, including Claude or local models. Replies take a few seconds.',
  },
  {
    value: 'pinned',
    label: 'Always use live voice',
    description:
      'The quickest, most natural conversation, and you can interrupt it. Needs an OpenAI or Google API key.',
  },
];

export const LIVE_PROVIDER_CHOICES: ReadonlyArray<ExplainedOption<'openai' | 'google'>> = [
  { value: 'openai', label: 'OpenAI', description: 'Uses your OpenAI API key.' },
  { value: 'google', label: 'Google Gemini', description: 'Uses your Google API key.' },
];

export const DICTATION_BACKEND_OPTIONS: ReadonlyArray<ExplainedOption<VoiceDictationBackend>> = [
  { value: 'auto', label: 'Automatic (recommended)', description: 'Uses the best option you have: offline first, then a cloud key.' },
  { value: 'local', label: 'On this computer (offline)', description: 'Your voice never leaves your computer.' },
  { value: 'whisper-server', label: 'Whisper server on this computer', description: 'A whisper.cpp or faster-whisper server you run yourself. Your voice never leaves your computer.' },
  { value: 'openai', label: 'OpenAI (cloud)', description: 'Very accurate. Uses your OpenAI key.' },
  { value: 'groq', label: 'Groq (cloud)', description: 'Very fast Whisper in the cloud. Uses a Groq key you enter below, for speech only.' },
  { value: 'gemini', label: 'Google Gemini (cloud)', description: 'Uses your Google key.' },
  { value: 'compatible', label: 'Custom server', description: 'An OpenAI-compatible server you configured under Models & providers.' },
  { value: 'browser', label: 'Basic browser speech', description: 'Last-resort fallback; may not work in every setup.' },
];

export const TTS_BACKEND_OPTIONS: ReadonlyArray<ExplainedOption<VoiceTtsBackend>> = [
  { value: 'auto', label: 'Automatic (recommended)', description: 'Natural offline voice if downloaded, otherwise OpenAI, otherwise your computer’s voice.' },
  { value: 'local', label: 'Natural offline voice', description: 'Free and private. Download it below first.' },
  { value: 'openai', label: 'OpenAI voices (cloud)', description: 'Uses your OpenAI key.' },
  { value: 'compatible', label: 'Custom server', description: 'An OpenAI-compatible server you configured.' },
  { value: 'system', label: 'My computer’s built-in voice', description: 'Always available, sounds more robotic.' },
];

/** Common dictation languages; the value is a language tag accepted by the settings schema. */
export const DICTATION_LANGUAGE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '', label: 'Detect automatically' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'it', label: 'Italian' },
  { value: 'pt', label: 'Portuguese' },
  { value: 'nl', label: 'Dutch' },
  { value: 'tr', label: 'Turkish' },
  { value: 'ar', label: 'Arabic' },
  { value: 'ur', label: 'Urdu' },
  { value: 'hi', label: 'Hindi' },
  { value: 'zh', label: 'Chinese' },
  { value: 'ja', label: 'Japanese' },
  { value: 'ko', label: 'Korean' },
  { value: 'ru', label: 'Russian' },
];

/** Language options including the saved value when it isn't in the common list. */
export function dictationLanguageOptions(current: string): ReadonlyArray<{ value: string; label: string }> {
  if (DICTATION_LANGUAGE_OPTIONS.some((o) => o.value === current)) return DICTATION_LANGUAGE_OPTIONS;
  return [...DICTATION_LANGUAGE_OPTIONS, { value: current, label: current }];
}

/** Voice presets grouped by where they work, with the provider suffix removed from each label. */
export function voicePresetGroups(): Array<{ group: string; options: Array<{ value: string; label: string }> }> {
  const groups: Array<{ group: string; match: RegExp }> = [
    { group: 'Offline voice (free)', match: /Kokoro/ },
    { group: 'OpenAI', match: /OpenAI/ },
    { group: 'Gemini live voice', match: /Gemini/ },
  ];
  return groups.map(({ group, match }) => ({
    group,
    options: VOICE_PRESET_OPTIONS.filter((v) => match.test(v.label)).map((v) => ({
      value: v.id,
      label: v.label.replace(/\s*·[^)]*\)/, ')').replace(/\s*\(\)/, ''),
    })),
  }));
}

export type StatusTone = 'ok' | 'warn' | 'info';

/** One row of the "Is voice ready?" summary. */
export interface VoiceStatusRow {
  id: string;
  label: string;
  value: string;
  tone: StatusTone;
}

const DICTATION_NAMES: Record<string, string> = {
  local: 'On this computer (offline)',
  'whisper-server': 'Whisper server on this computer',
  groq: 'Groq (cloud)',
  openai: 'OpenAI (cloud)',
  gemini: 'Google Gemini (cloud)',
  compatible: 'Your custom server',
  browser: 'Basic browser speech',
};

const TTS_NAMES: Record<string, string> = {
  local: 'Natural offline voice',
  openai: 'OpenAI voice (cloud)',
  compatible: 'Your custom server',
  system: 'Your computer’s built-in voice',
};

/** Plain-language readiness summary for the top of Settings → Voice. */
export function describeVoiceStatus(
  caps: VoiceCapabilitiesSummary | null,
  permissions: MediaPermissionStatus | null
): VoiceStatusRow[] {
  const rows: VoiceStatusRow[] = [];
  const mic = permissions?.microphone ?? 'unknown';
  rows.push({
    id: 'microphone',
    label: 'Microphone',
    value: mic === 'granted' ? 'Allowed' : mic === 'denied' ? 'Blocked — allow it in your system settings' : 'Not allowed yet',
    tone: mic === 'granted' ? 'ok' : 'warn',
  });
  if (!caps) return rows;

  rows.push({
    id: 'dictation',
    label: 'Understanding your voice',
    value: caps.dictationBackend === 'none' ? 'Not set up — choose Automatic below' : DICTATION_NAMES[caps.dictationBackend] ?? caps.dictationBackend,
    tone: caps.dictationBackend === 'none' ? 'warn' : 'ok',
  });
  rows.push({
    id: 'tts',
    label: 'Spoken replies',
    value: caps.ttsBackend === 'none' ? 'Not set up — replies will be text only' : TTS_NAMES[caps.ttsBackend] ?? caps.ttsBackend,
    tone: caps.ttsBackend === 'none' ? 'warn' : 'ok',
  });
  const live = caps.defaultCallResolution.engine !== 'cascade';
  rows.push({
    id: 'call',
    label: 'Voice calls right now',
    value: !caps.callSupportedInMode
      ? 'Not available in this mode (dictation still works)'
      : live
        ? 'Live voice — fast and interruptible'
        : 'Your chat model answers out loud',
    tone: caps.callSupportedInMode ? 'ok' : 'info',
  });
  return rows;
}

/**
 * Warnings for explicitly chosen voice backends that cannot run right now (resolved to `'none'`).
 * The host refuses to silently fall back to another provider, so Settings must say why.
 */
export function voiceBackendWarnings(caps: Pick<VoiceCapabilitiesSummary, 'dictationBackend' | 'ttsBackend'> | null): string[] {
  if (!caps) return [];
  const warnings: string[] = [];
  if (caps.dictationBackend === 'none') {
    warnings.push('The service you picked for understanding your voice isn’t set up, so dictation and calls can’t hear you. Pick “Automatic” under Advanced, or add the missing API key.');
  }
  if (caps.ttsBackend === 'none') {
    warnings.push('The service you picked for spoken replies isn’t set up, so calls will answer in text only. Pick “Automatic” under Advanced, or download the offline voice.');
  }
  return warnings;
}

/** Copy and check for the address of a speech server on this computer. */
export const WHISPER_SERVER_SETTING = {
  label: 'Speech server address',
  description: 'The address your whisper.cpp or faster-whisper server listens on, such as http://127.0.0.1:8080/v1. Only addresses on this computer are accepted.',
  placeholder: 'http://127.0.0.1:8080/v1',
} as const;

/** Why the typed speech server address cannot be saved, or null (an empty field is allowed until it is chosen). */
export function whisperServerProblem(address: string, chosen: boolean): string | null {
  if (!address.trim()) return chosen ? 'Enter the address your speech server listens on.' : null;
  return loopbackUrlProblem(address);
}

/** Copy for the Groq key, which is used for speech to text only. */
export const GROQ_KEY_SETTING = {
  label: 'Groq API key',
  placeholder: 'Paste your Groq key (starts with gsk_)',
  savedPlaceholder: 'Saved. Enter a new key to replace it',
} as const;

/** Why Settings cannot be saved with a speech service whose key is missing, or null. */
export function speechKeyProblem(chosen: boolean, saved: boolean, typed: boolean, removing: boolean): string | null {
  if (!chosen) return null;
  return removing || (!saved && !typed) ? 'Enter the key, or choose another service.' : null;
}

/** Whether a key for one speech service is saved, in words. */
export function speechKeyStatus(saved: boolean, removing: boolean): string {
  if (removing) return 'The saved key will be removed when you save.';
  return saved ? 'A key is saved in your system keychain. It is only used for speech to text.' : 'No key saved yet. It is kept in your system keychain and only used for speech to text.';
}
