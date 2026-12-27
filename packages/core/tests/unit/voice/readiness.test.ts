import { describe, expect, it } from 'vitest';
import { callSetupProblem, dictationSetupProblem } from '../../../src/services/voice/readiness.js';
import type { VoiceCallResolution } from '../../../src/services/voice/types.js';

const resolution = (engine: VoiceCallResolution['engine']): VoiceCallResolution => ({
  engine, provider: engine === 'gemini-live' ? 'google' : 'openai', chatModel: 'anthropic:claude-opus-5-5',
  voiceModel: 'x', badgeLabel: 'x',
} as VoiceCallResolution);

describe('dictationSetupProblem', () => {
  it('says nothing when a speech-to-text engine is ready', () => {
    for (const backend of ['local', 'openai', 'gemini', 'compatible'] as const) {
      expect(dictationSetupProblem({ dictationBackend: backend })).toBeNull();
    }
  });

  it('counts the browser speech service as missing in a host without one (the desktop)', () => {
    expect(dictationSetupProblem({ dictationBackend: 'browser' })?.actions).toContain('download-whisper');
    expect(dictationSetupProblem({ dictationBackend: 'browser' }, { browserSpeech: true })).toBeNull();
    expect(callSetupProblem({ dictationBackend: 'browser', defaultCallResolution: resolution('cascade'), callSupportedInMode: true })).not.toBeNull();
  });

  it('explains the missing engine and offers the offline model and settings', () => {
    const problem = dictationSetupProblem({ dictationBackend: 'none' });
    expect(problem?.actions).toEqual(['download-whisper', 'open-voice-settings']);
    expect(problem?.message).toContain('Whisper Tiny');
  });
});

describe('callSetupProblem', () => {
  it('lets a live call start without speech-to-text, because the live model hears the user itself', () => {
    expect(callSetupProblem({ dictationBackend: 'none', defaultCallResolution: resolution('openai-realtime'), callSupportedInMode: true })).toBeNull();
  });

  it('blocks a call through the chat model when nothing can hear the user', () => {
    expect(callSetupProblem({ dictationBackend: 'none', defaultCallResolution: resolution('cascade'), callSupportedInMode: true })?.actions)
      .toContain('download-whisper');
    expect(callSetupProblem({ dictationBackend: 'local', defaultCallResolution: resolution('cascade'), callSupportedInMode: true })).toBeNull();
  });

  it('says calls are not available in a mode without them', () => {
    expect(callSetupProblem({ dictationBackend: 'local', defaultCallResolution: resolution('cascade'), callSupportedInMode: false })?.actions).toEqual([]);
  });
});
