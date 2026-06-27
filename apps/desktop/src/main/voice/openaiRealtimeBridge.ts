import {
  DEFAULT_OPENAI_REALTIME_MODEL,
  DEFAULT_OPENAI_STT_MODEL,
  buildVoiceSystemPrompt,
} from '@flexcrew/core/services/voice/index.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { desktopSettings } from '../settings/settingsService.js';

export interface OpenAIRealtimeSessionRequest {
  model?: string;
  voice?: string;
  mode: AgentMode;
  workspaceName?: string;
  hasScreenShare: boolean;
  hasCamera: boolean;
}

export interface OpenAIRealtimeSessionToken {
  ephemeralKey: string;
  model: string;
  voice: string;
  sdpExchangeUrl: string;
  expiresAt?: number;
}

const OPENAI_REALTIME_VOICES = new Set([
  'alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse', 'marin', 'cedar',
]);

function pickOpenAIVoice(requested?: string): string {
  const clean = (requested ?? '').trim().toLowerCase();
  return OPENAI_REALTIME_VOICES.has(clean) ? clean : 'alloy';
}

/**
 * Mint a short-lived single-session OpenAI Realtime ephemeral client secret in the trusted main process.
 * The user's real OpenAI API key NEVER leaves Electron main.
 */
export async function createOpenAIRealtimeSession(
  request: OpenAIRealtimeSessionRequest
): Promise<OpenAIRealtimeSessionToken> {
  const creds = desktopSettings.resolve('openai');
  if (!creds.apiKey) {
    throw new Error('Configure an OpenAI API key in Settings before starting OpenAI Realtime.');
  }

  const baseURL = creds.baseURL.replace(/\/$/, '');
  const model = request.model?.trim() || DEFAULT_OPENAI_REALTIME_MODEL;
  const voice = pickOpenAIVoice(request.voice || desktopSettings.snapshot().preferences.voicePreset);
  const instructions = buildVoiceSystemPrompt({
    mode: request.mode,
    workspaceName: request.workspaceName,
    hasScreenShare: request.hasScreenShare,
    hasCamera: request.hasCamera,
    hasAgentToolBridge: true,
  });

  const tools = [
    {
      type: 'function',
      name: 'run_flexcrew_task',
      description:
        'Delegate a workspace action to FlexCrew (read or edit files, run tools, search code/web, update designs/diagrams, use connected workspace apps). Always respect user approvals.',
      parameters: {
        type: 'object',
        properties: {
          task: {
            type: 'string',
            description: 'Clear, complete natural-language request for FlexCrew to execute in the active workspace.',
          },
        },
        required: ['task'],
      },
    },
  ];

  // Try the current GA `/realtime/client_secrets` endpoint first, then fall back to `/realtime/sessions`.
  const attempts: Array<{ url: string; body: Record<string, unknown>; sdpUrl: string }> = [
    {
      url: `${baseURL}/realtime/client_secrets`,
      body: {
        session: {
          type: 'realtime',
          model,
          instructions,
          audio: {
            input: {
              transcription: { model: DEFAULT_OPENAI_STT_MODEL },
              turn_detection: { type: 'server_vad', create_response: true, interrupt_response: true },
            },
            output: { voice },
          },
          tools,
        },
      },
      sdpUrl: `${baseURL}/realtime/calls`,
    },
    {
      url: `${baseURL}/realtime/sessions`,
      body: {
        model,
        voice,
        instructions,
        input_audio_transcription: { model: DEFAULT_OPENAI_STT_MODEL },
        turn_detection: { type: 'server_vad', create_response: true, interrupt_response: true },
        tools,
      },
      sdpUrl: `${baseURL}/realtime?model=${encodeURIComponent(model)}`,
    },
  ];

  let lastStatus = 0;
  for (const attempt of attempts) {
    const res = await fetch(attempt.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(attempt.body),
      signal: AbortSignal.timeout(15_000),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        value?: string;
        expires_at?: number;
        client_secret?: { value?: string; expires_at?: number };
      };
      const ephemeralKey = json.value ?? json.client_secret?.value;
      if (ephemeralKey) {
        return {
          ephemeralKey,
          model,
          voice,
          sdpExchangeUrl: attempt.sdpUrl,
          expiresAt: json.expires_at ?? json.client_secret?.expires_at,
        };
      }
    }

    lastStatus = res.status;
    if (res.status === 401 || res.status === 403) {
      throw new Error('OpenAI rejected the API key for Realtime Voice. Verify your key and tier in Settings.');
    }
  }

  throw new Error(
    `Could not start OpenAI Realtime session (HTTP ${lastStatus || 'network'}). You can switch Call Engine to Cascade mode to use standard OpenAI models.`
  );
}
