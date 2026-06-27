import { describe, expect, it } from 'vitest';
import {
  INITIAL_CALL_STATE,
  OFFLINE_VOICE_MODELS,
  StreamingSentenceChunker,
  buildVoiceSystemPrompt,
  crewCharacterForMode,
  derivePresenceMood,
  formatByteSize,
  isCallSupportedForMode,
  mapVoicePresetToKokoro,
  reduceCallState,
  resolveDictationBackend,
  resolveTtsBackend,
  resolveVoiceCallEngine,
  sanitizeForSpeech,
  supportsVisionModel,
} from '../../../src/services/voice/index.js';
import { preferencesSchema } from '../../../src/services/settings/preferences.js';

describe('voice capabilities & model resolution', () => {
  const defaultPrefs = {
    voiceCallEngine: 'auto' as const,
    voicePinnedProvider: 'openai' as const,
    voiceRealtimeModel: '',
  };

  it('enables call button in conversational & studio modes and restricts Finance/DataHub', () => {
    expect(isCallSupportedForMode('chat')).toBe(true);
    expect(isCallSupportedForMode('cowork')).toBe(true);
    expect(isCallSupportedForMode('build')).toBe(true);
    expect(isCallSupportedForMode('design')).toBe(true);
    expect(isCallSupportedForMode('diagram')).toBe(true);
    expect(isCallSupportedForMode('finance')).toBe(false);
    expect(isCallSupportedForMode('datahub')).toBe(false);
  });

  it('keeps Claude and Ollama on Cascade without silently switching to OpenAI', () => {
    const claudeRes = resolveVoiceCallEngine({
      activeModel: 'anthropic:claude-sonnet-4-5',
      configuredProviders: new Set(['anthropic', 'openai']),
      preferences: defaultPrefs,
    });
    expect(claudeRes.engine).toBe('cascade');
    expect(claudeRes.chatModel).toBe('anthropic:claude-sonnet-4-5');
    expect(claudeRes.voiceModel).toBe('anthropic:claude-sonnet-4-5');
    expect(claudeRes.supportsVision).toBe(true);
    expect(claudeRes.canOfferRealtimeUpgrade).toBe(true);
    expect(claudeRes.realtimeUpgradeProviders).toEqual(['openai']);

    const ollamaRes = resolveVoiceCallEngine({
      activeModel: 'ollama:llama3.2',
      configuredProviders: new Set(['ollama']),
      preferences: defaultPrefs,
    });
    expect(ollamaRes.engine).toBe('cascade');
    expect(ollamaRes.supportsVision).toBe(false);
    expect(ollamaRes.canOfferRealtimeUpgrade).toBe(false);
  });

  it('matches OpenAI and Google chat models to same-provider Native Realtime in Smart Auto', () => {
    const oaiRes = resolveVoiceCallEngine({
      activeModel: 'openai:gpt-5',
      configuredProviders: new Set(['openai']),
      preferences: defaultPrefs,
      discoveredRealtimeModels: { openai: ['gpt-realtime', 'gpt-realtime-mini'] },
    });
    expect(oaiRes.engine).toBe('openai-realtime');
    expect(oaiRes.chatModel).toBe('openai:gpt-5');
    expect(oaiRes.voiceModel).toBe('gpt-realtime');

    const gemRes = resolveVoiceCallEngine({
      activeModel: 'google:gemini-2.5-pro',
      configuredProviders: new Set(['google']),
      preferences: defaultPrefs,
      discoveredRealtimeModels: { google: ['gemini-2.5-flash-native-audio-preview-12-2025'] },
    });
    expect(gemRes.engine).toBe('gemini-live');
    expect(gemRes.chatModel).toBe('google:gemini-2.5-pro');
    expect(gemRes.voiceModel).toContain('native-audio');
  });

  it('honors Always-Cascade preference and explicit per-call overrides without changing chatModel', () => {
    const forcedCascade = resolveVoiceCallEngine({
      activeModel: 'openai:gpt-5',
      configuredProviders: new Set(['openai']),
      preferences: { ...defaultPrefs, voiceCallEngine: 'cascade' },
    });
    expect(forcedCascade.engine).toBe('cascade');
    expect(forcedCascade.voiceModel).toBe('openai:gpt-5');

    const explicitUpgrade = resolveVoiceCallEngine({
      activeModel: 'anthropic:claude-sonnet-4-5',
      configuredProviders: new Set(['anthropic', 'google']),
      preferences: defaultPrefs,
      sessionOverride: { engine: 'native-realtime', provider: 'google' },
    });
    expect(explicitUpgrade.engine).toBe('gemini-live');
    expect(explicitUpgrade.chatModel).toBe('anthropic:claude-sonnet-4-5');
  });

  it('detects vision capability accurately across providers', () => {
    expect(supportsVisionModel('openai', 'gpt-4o')).toBe(true);
    expect(supportsVisionModel('openai', 'gpt-3.5-turbo')).toBe(false);
    expect(supportsVisionModel('anthropic', 'claude-sonnet-4-5')).toBe(true);
    expect(supportsVisionModel('google', 'gemini-2.5-flash')).toBe(true);
    expect(supportsVisionModel('ollama', 'llava:latest')).toBe(true);
    expect(supportsVisionModel('ollama', 'qwen2.5-coder:14b')).toBe(false);
    expect(supportsVisionModel('claude-cli', 'default')).toBe(true);
    expect(supportsVisionModel('cursor-cli', 'default')).toBe(false);
  });

  it('resolves dictation and TTS backends cleanly with graceful fallbacks', () => {
    expect(
      resolveDictationBackend({
        activeProvider: 'anthropic',
        configuredProviders: new Set(['anthropic', 'openai']),
        preference: 'auto',
      })
    ).toBe('openai');
    expect(
      resolveDictationBackend({
        activeProvider: 'ollama',
        configuredProviders: new Set(['ollama']),
        preference: 'auto',
        localSttAvailable: true,
      })
    ).toBe('local');
    expect(
      resolveDictationBackend({
        activeProvider: 'anthropic',
        configuredProviders: new Set(['anthropic']),
        preference: 'auto',
        localSttAvailable: true,
      })
    ).toBe('local');
    expect(
      resolveDictationBackend({
        activeProvider: 'ollama',
        configuredProviders: new Set(['ollama']),
        preference: 'auto',
        localSttAvailable: false,
      })
    ).toBe('browser');
    expect(crewCharacterForMode('build')).toBe('bolt');
    expect(crewCharacterForMode('cowork')).toBe('hoot');
    expect(crewCharacterForMode('design')).toBe('sprout');
    expect(crewCharacterForMode('chat')).toBe('spark');
    expect(
      resolveTtsBackend({
        activeProvider: 'anthropic',
        configuredProviders: new Set(['anthropic']),
        preference: 'auto',
      })
    ).toBe('system');
    expect(
      resolveTtsBackend({
        activeProvider: 'anthropic',
        configuredProviders: new Set(['anthropic']),
        preference: 'auto',
        localTtsAvailable: true,
      })
    ).toBe('local');
    expect(
      resolveTtsBackend({
        activeProvider: 'ollama',
        configuredProviders: new Set(['ollama', 'openai']),
        preference: 'auto',
        localTtsAvailable: true,
      })
    ).toBe('local');
  });

  it('publishes transparent offline ONNX model metadata, Kokoro voice mapping, and byte formatting', () => {
    expect(OFFLINE_VOICE_MODELS.length).toBeGreaterThanOrEqual(3);
    for (const model of OFFLINE_VOICE_MODELS) {
      expect(model.sourceUrl).toMatch(/^https:\/\/huggingface\.co\/onnx-community\//);
      expect(model.whatItDownloads.length).toBeGreaterThan(20);
      expect(model.license.length).toBeGreaterThan(0);
    }
    expect(mapVoicePresetToKokoro('af_heart')).toBe('af_heart');
    expect(mapVoicePresetToKokoro('coral')).toBe('af_bella');
    expect(mapVoicePresetToKokoro('unknown-voice')).toBe('af_heart');
    expect(formatByteSize(0)).toBe('0 B');
    expect(formatByteSize(1536)).toBe('1.5 KB');
    expect(formatByteSize(75 * 1024 * 1024)).toBe('75.0 MB');
  });
});

describe('call state machine & presence mood', () => {
  it('tracks barge-in interruptions and approval pauses', () => {
    let s = reduceCallState(INITIAL_CALL_STATE, { type: 'START' });
    expect(s.phase).toBe('connecting');
    s = reduceCallState(s, { type: 'CONNECTED' });
    expect(s.phase).toBe('listening');
    s = reduceCallState(s, { type: 'USER_SPEECH_END' });
    expect(s.phase).toBe('thinking');
    s = reduceCallState(s, { type: 'TOOL_START', label: 'Reading InputBar.tsx' });
    expect(s.phase).toBe('tool_running');
    s = reduceCallState(s, { type: 'APPROVAL_NEEDED', label: 'Approve shell command' });
    expect(s.phase).toBe('awaiting_approval');
    s = reduceCallState(s, { type: 'APPROVAL_RESOLVED' });
    expect(s.phase).toBe('thinking');
    s = reduceCallState(s, { type: 'ASSISTANT_AUDIO_START' });
    expect(s.phase).toBe('speaking');
    s = reduceCallState(s, { type: 'USER_SPEECH_START' });
    expect(s.phase).toBe('listening');
    expect(s.bargeInCount).toBe(1);
  });

  it('derives unified presence mood prioritizing approvals and errors', () => {
    expect(
      derivePresenceMood({
        callActive: true,
        callPhase: 'speaking',
        dictating: false,
        agentProcessing: true,
        hasPendingApproval: true,
        activeToolLabel: 'run_shell',
        recentCompletion: false,
        hasError: false,
      })
    ).toBe('awaiting_approval');

    expect(
      derivePresenceMood({
        callActive: false,
        callPhase: 'idle',
        dictating: true,
        agentProcessing: false,
        hasPendingApproval: false,
        activeToolLabel: null,
        recentCompletion: false,
        hasError: false,
      })
    ).toBe('listening');
  });
});

describe('StreamingSentenceChunker & voice prompt', () => {
  it('streams clean spoken sentences while replacing fenced code blocks and preserving decimals', () => {
    const chunker = new StreamingSentenceChunker({ minChars: 12 });
    const out1 = chunker.push('Check version 2.5 first. Then we can ');
    expect(out1).toEqual(['Check version 2.5 first.']);
    const out2 = chunker.push('update `InputBar.tsx` like this:\n```ts\nconst x = 1;\n```\nReady to run? Let me know');
    expect(out2.join(' ')).toContain('update InputBar.tsx like this:');
    expect(out2.join(' ')).toContain('I included the code in the transcript.');
    expect(out2.join(' ')).toContain('Ready to run?');
    const tail = chunker.flush();
    expect(tail).toEqual(['Let me know']);
  });

  it('sanitizes markdown links and bare URLs', () => {
    expect(sanitizeForSpeech('See [the docs](https://example.com/a) and https://foo.bar/baz.')).toBe(
      'See the docs and the link in the transcript.'
    );
  });

  it('builds voice prompt referencing active screen/camera and tool bridge', () => {
    const prompt = buildVoiceSystemPrompt({
      mode: 'cowork',
      workspaceName: 'acme',
      hasScreenShare: true,
      hasCamera: true,
      hasAgentToolBridge: true,
    });
    expect(prompt).toContain('cowork (acme)');
    expect(prompt).toContain('sharing their screen');
    expect(prompt).toContain('camera');
    expect(prompt).toContain('run_flexcrew_task');
  });

  it('validates new voice and crew defaults in preferencesSchema', () => {
    const parsed = preferencesSchema.parse({});
    expect(parsed.voiceCallEngine).toBe('auto');
    expect(parsed.voiceDictationBackend).toBe('auto');
    expect(parsed.crewEnabled).toBe(false);
    expect(parsed.crewCharacterId).toBe('spark');
  });
});
