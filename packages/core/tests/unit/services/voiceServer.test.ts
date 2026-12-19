import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProviderId } from '../../../src/services/settings/types.js';
import { configurePrivacy } from '../../../src/services/privacy/runtime.js';
import { privacyPreferencesSchema } from '../../../src/services/privacy/policy.js';
import {
  GeminiLiveBridge,
  createOpenAIRealtimeSession,
  synthesizeSpeech,
  transcribeAudio,
  type OfflineSpeechEngine,
  type VoicePreferences,
  type VoiceServiceDeps,
  type VoiceSettingsPort,
} from '../../../src/services/voice/server/index.js';

/**
 * The host-side voice services run against injected ports only, so any host (Electron main, a web
 * server) can supply settings and the offline worker. These tests use in-memory fakes and a mocked
 * `fetch`; nothing here touches Electron or the user's real settings.
 */

const basePrefs: VoicePreferences = {
  voicePreset: 'alloy',
  voiceSpeechRate: 1,
  voiceDictationBackend: 'auto',
  voiceDictationLanguage: '',
  voiceWhisperServerUrl: '',
  voiceTtsBackend: 'auto',
  voiceOfflineSttModel: 'whisper-tiny',
};

function fakeSettings(options: {
  keys?: Partial<Record<ProviderId, string>>;
  prefs?: Partial<VoicePreferences>;
  models?: Partial<Record<ProviderId, string>>;
  groqKey?: string;
} = {}): VoiceSettingsPort {
  const keys = options.keys ?? {};
  return {
    speechServiceKey: () => options.groqKey,
    credentials: (provider) => ({ apiKey: keys[provider], baseURL: `https://${provider}.example/v1/` }),
    preferences: () => ({ ...basePrefs, ...options.prefs }),
    defaultProvider: () => 'anthropic',
    configuredProviders: () => new Set(Object.keys(keys) as ProviderId[]),
    savedModel: (provider) => options.models?.[provider],
  };
}

const deps = (settings: VoiceSettingsPort, offline: OfflineSpeechEngine | null = null): VoiceServiceDeps => ({ settings, offline });
const audio = Buffer.from('fake audio').toString('base64');

let home: string;
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  // Offline model lookups read $FLEXCREW_HOME; an empty home means "nothing downloaded".
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-voice-'));
  vi.stubEnv('FLEXCREW_HOME', home);
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fs.rmSync(home, { recursive: true, force: true });
});

describe('transcribeAudio', () => {
  it('uses the injected OpenAI credentials and cleans the transcript', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: ' [BLANK_AUDIO] hello there ' })));
    const result = await transcribeAudio(deps(fakeSettings({ keys: { openai: 'sk-test' }, prefs: { voiceDictationBackend: 'openai' } })), {
      audioBase64: audio,
      mimeType: 'audio/wav',
    });

    expect(result).toEqual({ text: 'hello there', backend: 'openai' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://openai.example/v1/audio/transcriptions');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer sk-test');
  });

  it('uses the saved Gemini model for Gemini dictation', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] }))
    );
    await transcribeAudio(
      deps(fakeSettings({ keys: { google: 'g-key' }, prefs: { voiceDictationBackend: 'gemini' }, models: { google: 'models/gemini-2.5-flash' } })),
      { audioBase64: audio, mimeType: 'audio/wav' }
    );
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://google.example/v1/models/gemini-2.5-flash:generateContent');
  });

  it('reports an explicitly chosen backend that is not set up instead of using another provider', async () => {
    await expect(
      transcribeAudio(deps(fakeSettings({ keys: { google: 'g-key' }, prefs: { voiceDictationBackend: 'openai' } })), {
        audioBase64: audio,
        mimeType: 'audio/wav',
      })
    ).rejects.toThrow(/OpenAI speech-to-text is selected/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('a speech server on this computer', () => {
  const server = { voiceDictationBackend: 'whisper-server' as const, voiceWhisperServerUrl: 'http://127.0.0.1:8080/v1/' };

  it('sends the audio there with no key, refuses redirects, and sends the bare language code', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: ' open notes ' })));
    const result = await transcribeAudio(deps(fakeSettings({ keys: { openai: 'sk-test' }, prefs: { ...server, voiceDictationLanguage: 'pt-BR' } })), {
      audioBase64: audio,
      mimeType: 'audio/wav',
    });
    expect(result).toEqual({ text: 'open notes', backend: 'whisper-server' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://127.0.0.1:8080/v1/audio/transcriptions');
    expect(init?.redirect).toBe('error');
    expect(init?.headers).toEqual({});
    expect((init?.body as FormData).get('language')).toBe('pt');
  });

  it('is never chosen by Automatic, and a saved address that is not on this computer is not used', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: 'hi' })));
    await transcribeAudio(deps(fakeSettings({ keys: { openai: 'sk-test' }, prefs: { voiceWhisperServerUrl: 'http://127.0.0.1:8080/v1' } })), { audioBase64: audio, mimeType: 'audio/wav' });
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://openai.example/v1/audio/transcriptions');
    fetchMock.mockReset();
    await expect(
      transcribeAudio(deps(fakeSettings({ keys: { openai: 'sk-test' }, prefs: { ...server, voiceWhisperServerUrl: 'http://localhost:8080/v1' } })), { audioBase64: audio, mimeType: 'audio/wav' })
    ).rejects.toThrow(/Whisper server on this computer speech-to-text is selected/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is the one service private mode may use besides the offline model', async () => {
    configurePrivacy({ ...privacyPreferencesSchema.parse({ privateMode: true, privateModel: 'ollama:llama3' }), providers: [] });
    try {
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: 'kept local' })));
      expect(await transcribeAudio(deps(fakeSettings({ keys: { openai: 'sk-test' }, prefs: server })), { audioBase64: audio, mimeType: 'audio/wav' })).toEqual({ text: 'kept local', backend: 'whisper-server' });
      fetchMock.mockReset();
      await expect(transcribeAudio(deps(fakeSettings({ keys: { openai: 'sk-test' }, prefs: { voiceDictationBackend: 'openai' } })), { audioBase64: audio, mimeType: 'audio/wav' })).rejects.toThrow(/Private mode requires/);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      configurePrivacy({ ...privacyPreferencesSchema.parse({}), providers: [] });
    }
  });

  it('says when the server does not answer', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(transcribeAudio(deps(fakeSettings({ prefs: server })), { audioBase64: audio, mimeType: 'audio/wav' })).rejects.toThrow(/did not answer/);
  });
});

describe('Groq speech to text', () => {
  it('uses the key saved for speech only, the fast model first, and refuses redirects', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: ' hello ' })));
    const result = await transcribeAudio(deps(fakeSettings({ groqKey: 'gsk-test', prefs: { voiceDictationBackend: 'groq', voiceDictationLanguage: 'de' } })), { audioBase64: audio, mimeType: 'audio/wav' });
    expect(result).toEqual({ text: 'hello', backend: 'groq' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer gsk-test');
    expect(init?.redirect).toBe('error');
    expect((init?.body as FormData).get('model')).toBe('whisper-large-v3-turbo');
    expect((init?.body as FormData).get('language')).toBe('de');
  });

  it('is used only when chosen with a key, and says what to fix', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: 'hi' })));
    await transcribeAudio(deps(fakeSettings({ groqKey: 'gsk-test', keys: { openai: 'sk-test' } })), { audioBase64: audio, mimeType: 'audio/wav' });
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://openai.example/v1/audio/transcriptions');
    fetchMock.mockReset();
    await expect(transcribeAudio(deps(fakeSettings({ keys: { openai: 'sk-test' }, prefs: { voiceDictationBackend: 'groq' } })), { audioBase64: audio, mimeType: 'audio/wav' })).rejects.toThrow(/Groq speech-to-text is selected/);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 401 }));
    await expect(transcribeAudio(deps(fakeSettings({ groqKey: 'bad', prefs: { voiceDictationBackend: 'groq' } })), { audioBase64: audio, mimeType: 'audio/wav' })).rejects.toThrow(/Groq refused the key/);
  });

  it('is never used in private mode', async () => {
    configurePrivacy({ ...privacyPreferencesSchema.parse({ privateMode: true, privateModel: 'ollama:llama3' }), providers: [] });
    try {
      await expect(transcribeAudio(deps(fakeSettings({ groqKey: 'gsk-test', prefs: { voiceDictationBackend: 'groq' } })), { audioBase64: audio, mimeType: 'audio/wav' })).rejects.toThrow(/Private mode requires/);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      configurePrivacy({ ...privacyPreferencesSchema.parse({}), providers: [] });
    }
  });
});

describe('synthesizeSpeech', () => {
  it('uses the offline engine when Kokoro is installed', async () => {
    const offline: OfflineSpeechEngine = {
      isKokoroInstalled: () => true,
      synthesize: vi.fn(async () => ({ audioBase64: 'UklGRg==', mimeType: 'audio/wav' })),
      transcribe: vi.fn(),
    };
    const result = await synthesizeSpeech(deps(fakeSettings({ prefs: { voiceSpeechRate: 1.25 } }), offline), { text: 'Hello.' });

    expect(result).toMatchObject({ backend: 'local', audioBase64: 'UklGRg==' });
    expect(offline.synthesize).toHaveBeenCalledWith('Hello.', 'alloy', 1.25);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the speaking speed to OpenAI only when it is not normal', async () => {
    fetchMock.mockImplementation(async () => new Response(new Uint8Array([1, 2, 3])));
    const settings = fakeSettings({ keys: { openai: 'sk-test' }, prefs: { voiceTtsBackend: 'openai' } });

    await synthesizeSpeech(deps(settings), { text: 'Hi.', rate: 1 });
    await synthesizeSpeech(deps(settings), { text: 'Hi.', rate: 1.5 });

    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies[0]).not.toHaveProperty('speed');
    expect(bodies[1]).toMatchObject({ speed: 1.5, voice: 'alloy' });
  });

  it('refuses an explicit offline voice when no offline engine is available', async () => {
    await expect(
      synthesizeSpeech(deps(fakeSettings({ prefs: { voiceTtsBackend: 'local' } }), null), { text: 'Hi.' })
    ).rejects.toThrow(/Offline Kokoro text-to-speech is selected/);
  });
});

describe('realtime voice', () => {
  const request = { mode: 'chat' as const, hasScreenShare: false, hasCamera: false };

  it('mints an OpenAI ephemeral secret and returns only that secret', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ value: 'ek_123', expires_at: 99 })));
    const token = await createOpenAIRealtimeSession(fakeSettings({ keys: { openai: 'sk-secret' } }), request);

    expect(token).toMatchObject({ ephemeralKey: 'ek_123', sdpExchangeUrl: 'https://openai.example/v1/realtime/calls' });
    expect(JSON.stringify(token)).not.toContain('sk-secret');
  });

  it('requires the provider keys from the settings port', async () => {
    await expect(createOpenAIRealtimeSession(fakeSettings(), request)).rejects.toThrow(/OpenAI API key/);
    const bridge = new GeminiLiveBridge(() => undefined, fakeSettings());
    await expect(bridge.start(request)).rejects.toThrow(/Gemini API key/);
  });
});
