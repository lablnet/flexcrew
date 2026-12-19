import { postTranscription } from '../openai/transcription.js';

export const GROQ_SPEECH_URL = 'https://api.groq.com/openai/v1';
/** Tried in order: the fast model first, then the full one. */
export const GROQ_SPEECH_MODELS = ['whisper-large-v3-turbo', 'whisper-large-v3'] as const;

/** Transcribe with Groq's OpenAI-style endpoint, using the key saved for speech only. */
export async function transcribeWithGroq(apiKey: string | undefined, audioBytes: Buffer, mimeType: string, language?: string): Promise<string> {
  if (!apiKey) throw new Error('Add a Groq key in Settings → Voice to use Groq for speech to text.');
  const outcome = await postTranscription({ baseURL: GROQ_SPEECH_URL, apiKey, models: GROQ_SPEECH_MODELS, redirect: 'error' }, audioBytes, mimeType, language);
  if (outcome.ok) return outcome.text;
  if (outcome.status === 401 || outcome.status === 403) throw new Error('Groq refused the key. Check it in Settings → Voice.');
  if (outcome.status === 429) throw new Error('Groq says too many requests right now. Try again in a moment.');
  throw new Error(`Groq speech to text failed (HTTP ${outcome.status || 'network'}).`);
}
