import { DEFAULT_OPENAI_TTS_MODEL, FALLBACK_OPENAI_TTS_MODEL } from '../../../voiceModels.js';
import { isNormalSpeechRate } from '../../../speechRate.js';
import type { VoiceSettingsPort } from '../../ports.js';
import { TEXT_TO_SPEECH_TIMEOUT_MS, fetchWithModelFallback, openAiCompatibleCredentials } from '../http.js';

/** Speak with OpenAI or an OpenAI-compatible server; returns MP3 bytes, or null on any failure. */
export async function synthesizeWithOpenAICompatible(
  settings: VoiceSettingsPort,
  provider: 'openai' | 'compatible',
  text: string,
  voice: string,
  rate: number
): Promise<Buffer | null> {
  const { baseURL, apiKey } = openAiCompatibleCredentials(settings, provider);
  if (!apiKey) return null;

  const models =
    provider === 'openai'
      ? [DEFAULT_OPENAI_TTS_MODEL, FALLBACK_OPENAI_TTS_MODEL]
      : [FALLBACK_OPENAI_TTS_MODEL, DEFAULT_OPENAI_TTS_MODEL];

  try {
    const outcome = await fetchWithModelFallback(models, (model) =>
      fetch(`${baseURL}/audio/speech`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          input: text,
          voice: voice || 'alloy',
          response_format: 'mp3',
          // Omitted at normal speed so strict OpenAI-compatible servers never see an unknown field.
          ...(isNormalSpeechRate(rate) ? {} : { speed: rate }),
        }),
        signal: AbortSignal.timeout(TEXT_TO_SPEECH_TIMEOUT_MS),
      })
    );
    return outcome.ok ? Buffer.from(await outcome.response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
