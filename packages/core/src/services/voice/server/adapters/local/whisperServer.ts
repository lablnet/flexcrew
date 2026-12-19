import { loopbackSpeechUrl } from '../../../loopbackUrl.js';
import { postTranscription } from '../openai/transcription.js';

/** whisper.cpp ignores the model name; faster-whisper servers want a real one. */
export const WHISPER_SERVER_MODEL = 'whisper-1';

/**
 * Transcribe with a whisper.cpp or faster-whisper server on this computer. The address must be a
 * literal loopback address and a redirect is refused, so the audio never leaves the computer.
 */
export async function transcribeWithWhisperServer(
  address: string,
  audioBytes: Buffer,
  mimeType: string,
  language?: string
): Promise<string> {
  const baseURL = loopbackSpeechUrl(address);
  if (!baseURL) throw new Error('The speech server address must be on this computer, such as http://127.0.0.1:8080/v1. Fix it in Settings → Voice.');
  let outcome: Awaited<ReturnType<typeof postTranscription>>;
  try {
    outcome = await postTranscription({ baseURL, models: [WHISPER_SERVER_MODEL], redirect: 'error' }, audioBytes, mimeType, language);
  } catch {
    throw new Error(`The speech server at ${baseURL} did not answer. Start it, or choose another service in Settings → Voice.`);
  }
  if (outcome.ok) return outcome.text;
  throw new Error(`The speech server at ${baseURL} refused the audio (HTTP ${outcome.status || 'network'}).`);
}
