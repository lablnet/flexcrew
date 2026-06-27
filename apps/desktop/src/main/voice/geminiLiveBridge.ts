import {
  DEFAULT_GEMINI_LIVE_MODEL,
  buildVoiceSystemPrompt,
} from '@flexcrew/core/services/voice/index.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { desktopSettings } from '../settings/settingsService.js';

export type GeminiLiveEvent =
  | { type: 'ready' }
  | { type: 'audio'; pcm24kBase64: string }
  | { type: 'user-transcript'; text: string }
  | { type: 'assistant-transcript'; text: string }
  | { type: 'interrupted' }
  | { type: 'turn-complete' }
  | { type: 'tool-call'; callId: string; name: string; args: Record<string, unknown> }
  | { type: 'error'; message: string }
  | { type: 'closed' };

export interface GeminiLiveStartOptions {
  model?: string;
  voice?: string;
  mode: AgentMode;
  workspaceName?: string;
  hasScreenShare: boolean;
  hasCamera: boolean;
}

const GEMINI_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede', 'Leda', 'Orus', 'Zephyr']);

function pickGeminiVoice(requested?: string): string {
  const trimmed = (requested ?? '').trim();
  const matched = [...GEMINI_VOICES].find((v) => v.toLowerCase() === trimmed.toLowerCase());
  return matched ?? 'Aoede';
}

/**
 * Host-owned WebSocket bridge to Google's Gemini Live API (`BidiGenerateContent`).
 * Keeps the Gemini API key strictly inside Electron main and streams 16kHz PCM in / 24kHz PCM out.
 */
export class GeminiLiveBridge {
  private socket: WebSocket | null = null;
  private setupComplete = false;
  private readonly emit: (event: GeminiLiveEvent) => void;

  constructor(emit: (event: GeminiLiveEvent) => void) {
    this.emit = emit;
  }

  get active(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  async start(options: GeminiLiveStartOptions): Promise<{ model: string; voice: string }> {
    this.stop();

    const creds = desktopSettings.resolve('google');
    if (!creds.apiKey) {
      throw new Error('Configure a Google Gemini API key in Settings before starting Gemini Live.');
    }

    const model = (options.model?.trim() || DEFAULT_GEMINI_LIVE_MODEL).replace(/^models\//, '');
    const voice = pickGeminiVoice(options.voice || desktopSettings.snapshot().preferences.voicePreset);
    const wsUrl =
      `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(creds.apiKey)}`;

    const instructions = buildVoiceSystemPrompt({
      mode: options.mode,
      workspaceName: options.workspaceName,
      hasScreenShare: options.hasScreenShare,
      hasCamera: options.hasCamera,
      hasAgentToolBridge: true,
    });

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      this.socket = ws;
      this.setupComplete = false;
      let settled = false;

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          ws.close();
          reject(new Error('Gemini Live connection timed out. Check network connectivity or try Cascade mode.'));
        }
      }, 15_000);

      ws.addEventListener('open', () => {
        const setupPayload = {
          setup: {
            model: `models/${model}`,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: voice },
                },
              },
            },
            systemInstruction: {
              parts: [{ text: instructions }],
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [
              {
                functionDeclarations: [
                  {
                    name: 'run_flexcrew_task',
                    description:
                      'Execute a workspace task via FlexCrew (read/edit files, run workspace tools, search web/code, update designs/diagrams, use connected apps).',
                    parameters: {
                      type: 'OBJECT',
                      properties: {
                        task: {
                          type: 'STRING',
                          description: 'Clear natural-language task for FlexCrew to execute.',
                        },
                      },
                      required: ['task'],
                    },
                  },
                ],
              },
            ],
          },
        };
        ws.send(JSON.stringify(setupPayload));
      });

      ws.addEventListener('message', async (event) => {
        let rawText = '';
        if (typeof event.data === 'string') {
          rawText = event.data;
        } else if (event.data instanceof Blob) {
          rawText = await event.data.text();
        } else if (event.data instanceof ArrayBuffer) {
          rawText = Buffer.from(event.data).toString('utf8');
        }
        if (!rawText) return;

        let msg: Record<string, any>;
        try {
          msg = JSON.parse(rawText) as Record<string, any>;
        } catch {
          return;
        }

        if (msg.setupComplete && !this.setupComplete) {
          this.setupComplete = true;
          clearTimeout(timeout);
          if (!settled) {
            settled = true;
            resolve();
          }
          this.emit({ type: 'ready' });
          return;
        }

        const serverContent = msg.serverContent;
        if (serverContent) {
          if (serverContent.interrupted) {
            this.emit({ type: 'interrupted' });
          }
          if (serverContent.inputTranscription?.text) {
            this.emit({
              type: 'user-transcript',
              text: String(serverContent.inputTranscription.text),
            });
          }
          if (serverContent.outputTranscription?.text) {
            this.emit({
              type: 'assistant-transcript',
              text: String(serverContent.outputTranscription.text),
            });
          }
          const parts = serverContent.modelTurn?.parts;
          if (Array.isArray(parts)) {
            for (const part of parts) {
              const inline = part?.inlineData;
              if (inline?.data && typeof inline.mimeType === 'string' && inline.mimeType.startsWith('audio/pcm')) {
                this.emit({ type: 'audio', pcm24kBase64: String(inline.data) });
              }
            }
          }
          if (serverContent.turnComplete) {
            this.emit({ type: 'turn-complete' });
          }
        }

        const toolCalls = msg.toolCall?.functionCalls;
        if (Array.isArray(toolCalls)) {
          for (const call of toolCalls) {
            this.emit({
              type: 'tool-call',
              callId: String(call.id ?? Date.now()),
              name: String(call.name ?? 'run_flexcrew_task'),
              args: (call.args && typeof call.args === 'object' ? call.args : {}) as Record<string, unknown>,
            });
          }
        }
      });

      ws.addEventListener('error', () => {
        clearTimeout(timeout);
        const errMsg = 'Gemini Live WebSocket error. Verify your Gemini API key and Live model availability.';
        if (!settled) {
          settled = true;
          reject(new Error(errMsg));
        } else {
          this.emit({ type: 'error', message: errMsg });
        }
      });

      ws.addEventListener('close', (closeEvent) => {
        clearTimeout(timeout);
        if (this.socket === ws) {
          this.socket = null;
          this.setupComplete = false;
        }
        if (!settled) {
          settled = true;
          reject(
            new Error(
              `Gemini Live closed before setup completed (code ${closeEvent.code}). Check model access or switch Call Engine to Cascade.`
            )
          );
        } else {
          this.emit({ type: 'closed' });
        }
      });
    });

    return { model, voice };
  }

  /** Stream a base64-encoded 16kHz mono 16-bit PCM microphone audio chunk. */
  sendAudioChunk(pcm16kBase64: string): void {
    if (!this.active || !this.setupComplete || !pcm16kBase64) return;
    this.socket!.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            mimeType: 'audio/pcm;rate=16000',
            data: pcm16kBase64,
          },
        },
      })
    );
  }

  /** Stream a compressed JPEG video or screen-share frame. */
  sendVideoFrame(jpegBase64: string): void {
    if (!this.active || !this.setupComplete || !jpegBase64) return;
    this.socket!.send(
      JSON.stringify({
        realtimeInput: {
          video: {
            mimeType: 'image/jpeg',
            data: jpegBase64,
          },
        },
      })
    );
  }

  /** Send an explicit user text turn during an active Live call. */
  sendText(text: string): void {
    if (!this.active || !this.setupComplete || !text.trim()) return;
    this.socket!.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: text.trim() }] }],
          turnComplete: true,
        },
      })
    );
  }

  /** Return tool execution output back to Gemini Live so it can speak the result. */
  sendToolResponse(callId: string, name: string, output: string): void {
    if (!this.active || !this.setupComplete) return;
    this.socket!.send(
      JSON.stringify({
        toolResponse: {
          functionResponses: [
            {
              id: callId,
              name,
              response: { result: output },
            },
          ],
        },
      })
    );
  }

  stop(): void {
    const ws = this.socket;
    this.socket = null;
    this.setupComplete = false;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    }
  }
}
