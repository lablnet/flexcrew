import { RUN_FLEXCREW_TASK_TOOL } from '../../../../../prompts/tools/voice/index.js';
import { buildVoiceSystemPrompt } from '../../../../../prompts/voice/index.js';
import type { AgentMode } from '../../../../../types/agent.js';
import type { GeminiLiveEvent } from '../../../types.js';
import { DEFAULT_GEMINI_LIVE_MODEL } from '../../../voiceModels.js';
import type { VoiceSettingsPort } from '../../ports.js';
import { assertPrivateCapability } from '../../../../privacy/runtime.js';

export interface GeminiLiveStartOptions {
  model?: string;
  voice?: string;
  mode: AgentMode;
  workspaceName?: string;
  hasScreenShare: boolean;
  hasCamera: boolean;
}

/** `run_flexcrew_task` as a Gemini Live `functionDeclarations` entry (upper-case OpenAPI subset). */
function runFlexcrewTaskDeclaration() {
  return {
    name: RUN_FLEXCREW_TASK_TOOL.name,
    description: RUN_FLEXCREW_TASK_TOOL.description,
    parameters: {
      type: 'OBJECT',
      properties: {
        task: { type: 'STRING', description: RUN_FLEXCREW_TASK_TOOL.taskDescription },
        new_session: { type: 'BOOLEAN', description: RUN_FLEXCREW_TASK_TOOL.newSessionDescription },
      },
      required: ['task'],
    },
  };
}

const GEMINI_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede', 'Leda', 'Orus', 'Zephyr']);

function pickGeminiVoice(requested?: string): string {
  const trimmed = (requested ?? '').trim();
  const matched = [...GEMINI_VOICES].find((v) => v.toLowerCase() === trimmed.toLowerCase());
  return matched ?? 'Aoede';
}

/** Payloads per server message are JSON text; binary frames carry the same UTF-8 JSON. */
const decoder = new TextDecoder();

/**
 * Host-owned WebSocket bridge to Google's Gemini Live API (`BidiGenerateContent`).
 * Keeps the Gemini API key strictly on the host (Electron main, or a server) and streams 16kHz PCM in / 24kHz PCM out.
 *
 * Events from a socket that is no longer current (after stop/restart) are ignored, frames are
 * decoded synchronously so audio chunks keep their order, and `start()` calls are serialized.
 */
export class GeminiLiveBridge {
  private socket: WebSocket | null = null;
  private setupComplete = false;
  private readonly emit: (event: GeminiLiveEvent) => void;
  private readonly settings: VoiceSettingsPort;
  private startChain: Promise<unknown> = Promise.resolve();
  /** Rejects the start that is still connecting, so `stop()` never leaves the chain waiting. */
  private abortPendingStart: ((reason: Error) => void) | null = null;

  constructor(emit: (event: GeminiLiveEvent) => void, settings: VoiceSettingsPort) {
    this.emit = emit;
    this.settings = settings;
  }

  get active(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  /** Start (or restart) a Live session. Concurrent calls run one after another; the last one wins. */
  start(options: GeminiLiveStartOptions): Promise<{ model: string; voice: string }> {
    assertPrivateCapability('Cloud live voice');
    const run = this.startChain.catch(() => undefined).then(() => this.startNow(options));
    this.startChain = run;
    return run;
  }

  private async startNow(options: GeminiLiveStartOptions): Promise<{ model: string; voice: string }> {
    this.stop();

    const creds = this.settings.credentials('google');
    if (!creds.apiKey) {
      throw new Error('Configure a Google Gemini API key in Settings before starting Gemini Live.');
    }

    const model = (options.model?.trim() || DEFAULT_GEMINI_LIVE_MODEL).replace(/^models\//, '');
    const voice = pickGeminiVoice(options.voice || this.settings.preferences().voicePreset);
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
      ws.binaryType = 'arraybuffer';
      this.socket = ws;
      this.setupComplete = false;
      let settled = false;
      const current = () => this.socket === ws;
      this.abortPendingStart = (reason) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        reject(reason);
      };

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          if (current()) this.stop();
          else ws.close();
          reject(new Error('Gemini Live connection timed out. Check network connectivity or try Cascade mode.'));
        }
      }, 15_000);

      ws.addEventListener('open', () => {
        if (!current()) return;
        ws.send(
          JSON.stringify({
            setup: {
              model: `models/${model}`,
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
              },
              systemInstruction: { parts: [{ text: instructions }] },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [{ functionDeclarations: [runFlexcrewTaskDeclaration()] }],
            },
          })
        );
      });

      ws.addEventListener('message', (event) => {
        if (!current()) return;
        const rawText =
          typeof event.data === 'string'
            ? event.data
            : event.data instanceof ArrayBuffer
              ? decoder.decode(event.data)
              : '';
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
          if (serverContent.interrupted) this.emit({ type: 'interrupted' });
          if (serverContent.inputTranscription?.text) {
            this.emit({ type: 'user-transcript', text: String(serverContent.inputTranscription.text) });
          }
          if (serverContent.outputTranscription?.text) {
            this.emit({ type: 'assistant-transcript', text: String(serverContent.outputTranscription.text) });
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
          if (serverContent.turnComplete) this.emit({ type: 'turn-complete' });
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
        if (!current()) return;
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
        if (!current()) return;
        this.socket = null;
        this.setupComplete = false;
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

  /**
   * Close the current session. A start that is still connecting is rejected and its socket closed
   * immediately, so a following `start()` (stop → start on restart) runs without waiting.
   */
  stop(): void {
    const abort = this.abortPendingStart;
    this.abortPendingStart = null;
    abort?.(new Error('Gemini Live start was superseded.'));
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
