import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';
import { createGuardedFetch } from '../../../lib/llm/guardedFetch.js';
import { assertSafeModelUrl } from '../../../lib/llm/urlGuard.js';
import { ProviderKeyService } from '../../provider-keys/service/providerKeyService.js';

const realtimeBody = z.object({
  model: z.string().trim().min(1).max(120).default('gpt-4o-realtime-preview'),
  voice: z.enum(['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse']).default('verse'),
  instructions: z.string().max(8000).optional(),
  /** Lets the voice model start work in a new chat through the `run_flexcrew_task` function. */
  tasks: z.boolean().default(true),
});

export const RUN_TASK_TOOL = {
  type: 'function',
  name: 'run_flexcrew_task',
  description: 'Start a task in a new FlexCrew chat (research, writing, coding, anything that takes more than a quick answer). Returns at once; you are told when it finishes. Use it only when the user asks for work to be done.',
  parameters: { type: 'object', properties: { task: { type: 'string', description: 'A complete, self-contained description of the task.' } }, required: ['task'] },
} as const;

const transcribeBody = z.object({
  mime: z.string().trim().min(1).max(100).default('audio/webm'),
  data: z.string().min(1).max(12_000_000),
});

const synthesizeBody = z.object({
  text: z.string().trim().min(1).max(4096),
  voice: z.enum(['alloy', 'ash', 'coral', 'echo', 'fable', 'onyx', 'nova', 'sage', 'shimmer']).default('alloy'),
});

/**
 * BYOK Voice endpoints (`/api/voice`):
 * - `POST /realtime-session`: mints an ephemeral OpenAI Realtime WebRTC client secret
 * - `POST /transcribe`: Whisper STT proxy using the user's OpenAI key
 * - `POST /synthesize`: TTS proxy using the user's OpenAI key
 */
export function createVoiceRouter(container: Container): Router {
  const keys = new ProviderKeyService(container.db, container.secretBox);
  // Checks the resolved IP when connecting, so a name that later points at a private address is refused.
  const safeFetch = createGuardedFetch(container.env.ALLOW_PRIVATE_MODEL_HOSTS);
  const router = Router();

  router.post('/realtime-session', validateZod({ body: realtimeBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof realtimeBody>>(req);
    const creds = await keys.resolve(currentUser(req).id, 'openai');
    if (!creds.apiKey) throw ApiError.badRequest('Add your OpenAI API key in Settings to use Realtime Voice.');

    const baseUrl = (creds.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
    await assertSafeModelUrl(baseUrl, container.env.ALLOW_PRIVATE_MODEL_HOSTS);
    const response = await safeFetch(`${baseUrl}/realtime/sessions`, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${creds.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: body.model,
        voice: body.voice,
        instructions: body.instructions ?? 'You are FlexCrew in an interactive voice call. Be concise, natural, and helpful.',
        input_audio_transcription: { model: 'whisper-1' },
        ...(body.tasks ? { tools: [RUN_TASK_TOOL], tool_choice: 'auto' } : {}),
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw ApiError.badRequest(`OpenAI Realtime session failed (${response.status}): ${text.slice(0, 200)}`);
    }
    const data = (await response.json()) as { client_secret?: { value?: string; expires_at?: number } };
    const clientSecret = data.client_secret?.value;
    if (!clientSecret) throw ApiError.badRequest('OpenAI did not return a realtime client secret.');
    res.json({ clientSecret, expiresAt: data.client_secret?.expires_at ?? null, model: body.model, voice: body.voice });
  });

  router.post('/transcribe', validateZod({ body: transcribeBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof transcribeBody>>(req);
    const creds = await keys.resolve(currentUser(req).id, 'openai');
    if (!creds.apiKey) throw ApiError.badRequest('Add your OpenAI API key in Settings for server transcription.');

    const bytes = Buffer.from(body.data, 'base64');
    const ext = body.mime.includes('wav') ? 'wav' : body.mime.includes('mp4') ? 'm4a' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: body.mime }), `audio.${ext}`);
    form.append('model', 'whisper-1');

    const baseUrl = (creds.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
    await assertSafeModelUrl(baseUrl, container.env.ALLOW_PRIVATE_MODEL_HOSTS);
    const response = await safeFetch(`${baseUrl}/audio/transcriptions`, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: `Bearer ${creds.apiKey}` },
      body: form,
    });
    if (!response.ok) throw ApiError.badRequest(`Transcription failed (${response.status})`);
    const data = (await response.json()) as { text?: string };
    res.json({ text: data.text ?? '' });
  });

  router.post('/synthesize', validateZod({ body: synthesizeBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof synthesizeBody>>(req);
    const creds = await keys.resolve(currentUser(req).id, 'openai');
    if (!creds.apiKey) throw ApiError.badRequest('Add your OpenAI API key in Settings for server TTS.');

    const baseUrl = (creds.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
    await assertSafeModelUrl(baseUrl, container.env.ALLOW_PRIVATE_MODEL_HOSTS);
    const response = await safeFetch(`${baseUrl}/audio/speech`, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${creds.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: 'tts-1', voice: body.voice, input: body.text }),
    });
    if (!response.ok) throw ApiError.badRequest(`Speech synthesis failed (${response.status})`);
    const buf = Buffer.from(await response.arrayBuffer());
    res.json({ mime: 'audio/mpeg', data: buf.toString('base64') });
  });

  return router;
}
