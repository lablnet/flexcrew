import type { AgentMode } from '../../types/agent.js';
import type { ProviderId } from '../settings/types.js';
import type { VoiceCallEnginePreference, VoiceCallResolution, VoicePreferencesSubset } from './types.js';
import {
  defaultRealtimeModelFor,
  isRealtimeVoiceModel,
  parseVoiceModelId,
  realtimeModelSupportsVision,
  shortModelLabel,
  supportsVisionModel,
} from './voiceModels.js';

/** Where calls are offered, and which engine (Cascade or live OpenAI/Gemini voice) a call uses. */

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
