import { RUN_FLEXCREW_TASK_TOOL } from '../../../../../prompts/tools/voice/index.js';
import { buildVoiceSystemPrompt } from '../../../../../prompts/voice/index.js';
import type { AgentMode } from '../../../../../types/agent.js';
import { clampSpeechRate, isNormalSpeechRate } from '../../../speechRate.js';
import type { OpenAIRealtimeSessionInfo } from '../../../types.js';
import { DEFAULT_OPENAI_REALTIME_MODEL, DEFAULT_OPENAI_STT_MODEL } from '../../../voiceModels.js';
import type { VoiceSettingsPort } from '../../ports.js';
import { trimBaseURL } from '../http.js';
import { assertPrivateCapability } from '../../../../privacy/runtime.js';

export interface OpenAIRealtimeSessionRequest {
  model?: string;
  voice?: string;
  mode: AgentMode;
  workspaceName?: string;
  hasScreenShare: boolean;
  hasCamera: boolean;
}

/** `run_flexcrew_task` as an OpenAI Realtime session `tools` entry (JSON Schema). */
function runFlexcrewTaskTool() {
  return {
    type: 'function',
    name: RUN_FLEXCREW_TASK_TOOL.name,
    description: RUN_FLEXCREW_TASK_TOOL.description,
    parameters: {
      type: 'object',
      properties: {
        task: { type: 'string', description: RUN_FLEXCREW_TASK_TOOL.taskDescription },
        new_session: { type: 'boolean', description: RUN_FLEXCREW_TASK_TOOL.newSessionDescription },
      },
      required: ['task'],
    },
  };
}

const OPENAI_REALTIME_VOICES = new Set([
  'alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse', 'marin', 'cedar',
]);

function pickOpenAIVoice(requested?: string): string {
  const clean = (requested ?? '').trim().toLowerCase();
  return OPENAI_REALTIME_VOICES.has(clean) ? clean : 'alloy';
}

/**
 * Mint a short-lived single-session OpenAI Realtime ephemeral client secret on the trusted host.
 * The user's real OpenAI API key never leaves the host; the client only gets the ephemeral secret.
 */
export async function createOpenAIRealtimeSession(
  settings: VoiceSettingsPort,
  request: OpenAIRealtimeSessionRequest
): Promise<OpenAIRealtimeSessionInfo> {
  assertPrivateCapability('Cloud live voice');
  const creds = settings.credentials('openai');
  if (!creds.apiKey) {
    throw new Error('Configure an OpenAI API key in Settings before starting OpenAI Realtime.');
  }

  const baseURL = trimBaseURL(creds);
  const model = request.model?.trim() || DEFAULT_OPENAI_REALTIME_MODEL;
  const prefs = settings.preferences();
  const voice = pickOpenAIVoice(request.voice || prefs.voicePreset);
  const rate = clampSpeechRate(prefs.voiceSpeechRate);
  const instructions = buildVoiceSystemPrompt({
    mode: request.mode,
    workspaceName: request.workspaceName,
    hasScreenShare: request.hasScreenShare,
    hasCamera: request.hasCamera,
    hasAgentToolBridge: true,
  });

  const tools = [runFlexcrewTaskTool()];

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
            // Realtime accepts 0.25–1.5×; omitted at normal speed. (The legacy /sessions fallback below has no speed.)
            output: { voice, ...(isNormalSpeechRate(rate) ? {} : { speed: rate }) },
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
