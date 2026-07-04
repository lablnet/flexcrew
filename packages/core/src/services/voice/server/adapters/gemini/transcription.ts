import { buildTranscriptionPrompt } from '../../../../../prompts/voice/index.js';
import { DEFAULT_GEMINI_STT_MODEL } from '../../../voiceModels.js';
import type { VoiceSettingsPort } from '../../ports.js';
import { SPEECH_TO_TEXT_TIMEOUT_MS, trimBaseURL } from '../http.js';

/** Transcribe a short clip with a Gemini chat model (the saved Google model when it is a Gemini one). */
export async function transcribeWithGemini(
  settings: VoiceSettingsPort,
  audioBytes: Buffer,
  mimeType: string,
  language?: string
): Promise<string> {
  const creds = settings.credentials('google');
  if (!creds.apiKey) {
    throw new Error('Add a Google Gemini API key in Settings to use Gemini dictation.');
  }
  const baseURL = trimBaseURL(creds);
  const savedModel = settings.savedModel('google');
  const model =
    savedModel && /gemini/i.test(savedModel) ? savedModel.replace(/^models\//, '') : DEFAULT_GEMINI_STT_MODEL;

  const url = `${baseURL}/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': creds.apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: buildTranscriptionPrompt(language),
            },
            {
              inline_data: {
                mime_type: mimeType || 'audio/wav',
                data: audioBytes.toString('base64'),
              },
            },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    }),
    signal: AbortSignal.timeout(SPEECH_TO_TEXT_TIMEOUT_MS),
  });

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error('Gemini transcription rejected the API key. Check Google Gemini settings.');
    }
    throw new Error(`Gemini transcription failed (HTTP ${res.status}).`);
  }

  const body = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text =
    body.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join(' ')
      .trim() ?? '';
  return text.replace(/^["']|["']$/g, '').trim();
}
