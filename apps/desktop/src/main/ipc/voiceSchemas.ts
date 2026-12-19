import { OFFLINE_VOICE_MODELS, type OfflineVoiceModelId } from '@flexcrew/core/services/voice/offlineModels.js';
import { SPEECH_RATE_MAX, SPEECH_RATE_MIN } from '@flexcrew/core/services/voice/speechRate.js';
import {
  CALL_SUMMARY_MAX_ENTRIES,
  CALL_SUMMARY_MAX_ENTRY_CHARS,
  type CallTranscriptEntry,
} from '@flexcrew/core/services/voice/callSummary.js';
import type { CrewActionType, SynthesizeSpeechInput, TranscribeAudioInput } from '../../shared/types/voice.js';

/**
 * Input validation for voice & Desktop Crew IPC routes. Every renderer argument is checked here
 * before it reaches a service: type, enum membership, character set and size caps.
 *
 * (Hand-written rather than zod: `zod` is not a direct dependency of the desktop app and the
 * workspace install could not be updated in this change.)
 */

/** Largest base64 audio clip accepted (≈ 18 MB decoded, matching the STT cap). */
export const MAX_AUDIO_BASE64_CHARS = 25 * 1024 * 1024;
/** Largest Gemini Live PCM chunk (base64) — a few hundred ms of 16 kHz PCM is ~10 KB. */
export const MAX_LIVE_AUDIO_BASE64_CHARS = 1024 * 1024;
/** Largest Gemini Live JPEG frame (base64). */
export const MAX_LIVE_FRAME_BASE64_CHARS = 4 * 1024 * 1024;
export const MAX_LIVE_TEXT_CHARS = 8_000;
export const MAX_TOOL_OUTPUT_CHARS = 16_000;
export const MAX_TASK_CHARS = 8_000;
export const MAX_TRANSCRIPT_CHARS = 8_000;

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const AUDIO_MIME = /^audio\/[a-z0-9.+-]{1,40}(?:;\s*[a-z0-9-]{1,20}=[a-z0-9.,-]{1,40})*$/i;
const LANGUAGE = /^(?:auto|[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8}){0,3})$/;
const VOICE = /^[A-Za-z0-9_-]{1,40}$/;
const MODEL = /^[A-Za-z0-9._:/-]{1,128}$/;
const CALL_ID = /^[A-Za-z0-9._:-]{1,128}$/;

const OFFLINE_MODEL_IDS: ReadonlySet<string> = new Set(OFFLINE_VOICE_MODELS.map((m) => m.id));
const CREW_ACTIONS: ReadonlySet<CrewActionType> = new Set<CrewActionType>([
  'start-call',
  'toggle-mute',
  'toggle-screen',
  'end-call',
  'open-settings',
  'stop-flex-pilot',
  'open-flex-pilot',
]);

function fail(message: string): never {
  throw new Error(message);
}

function record(raw: unknown, what: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail(`${what} must be an object.`);
  return raw as Record<string, unknown>;
}

function base64(raw: unknown, maxChars: number, what: string): string {
  if (typeof raw !== 'string') fail(`${what} must be a base64 string.`);
  if (raw.length > maxChars) fail(`${what} is too large.`);
  if (!BASE64.test(raw)) fail(`${what} is not valid base64.`);
  return raw;
}

function boundedText(raw: unknown, maxChars: number, what: string, { allowEmpty = false } = {}): string {
  if (typeof raw !== 'string') fail(`${what} must be text.`);
  if (raw.length > maxChars) fail(`${what} is too long (max ${maxChars} characters).`);
  if (!allowEmpty && !raw.trim()) fail(`${what} must not be empty.`);
  return raw;
}

function optional<T>(raw: unknown, parse: (value: unknown) => T): T | undefined {
  return raw === undefined || raw === null || raw === '' ? undefined : parse(raw);
}

function matching(pattern: RegExp, what: string) {
  return (value: unknown): string => {
    if (typeof value !== 'string' || !pattern.test(value)) fail(`Invalid ${what}.`);
    return value;
  };
}

export function parseTranscribeInput(raw: unknown): TranscribeAudioInput {
  const input = record(raw, 'Transcription request');
  return {
    audioBase64: base64(input.audioBase64, MAX_AUDIO_BASE64_CHARS, 'Audio'),
    mimeType: matching(AUDIO_MIME, 'audio MIME type')(input.mimeType),
    language: optional(input.language, matching(LANGUAGE, 'language')),
  };
}

export function parseSynthesizeInput(raw: unknown): SynthesizeSpeechInput {
  const input = record(raw, 'Speech request');
  return {
    // Longer replies are trimmed by the TTS service; this only bounds the IPC payload.
    text: boundedText(input.text, 20_000, 'Speech text', { allowEmpty: true }),
    voice: optional(input.voice, matching(VOICE, 'voice')),
    rate: optional(input.rate, speechRate),
  };
}

/** Speaking speed: a finite number inside the supported range (no silent clamping of bad input). */
function speechRate(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < SPEECH_RATE_MIN || value > SPEECH_RATE_MAX) {
    fail('Invalid speaking speed.');
  }
  return value;
}

export interface RealtimeStartOptions {
  model?: string;
  voice?: string;
  hasScreenShare: boolean;
  hasCamera: boolean;
}

export function parseRealtimeStartOptions(raw: unknown): RealtimeStartOptions {
  const input = raw === undefined || raw === null ? {} : record(raw, 'Call options');
  return {
    model: optional(input.model, matching(MODEL, 'model')),
    voice: optional(input.voice, matching(VOICE, 'voice')),
    hasScreenShare: input.hasScreenShare === true,
    hasCamera: input.hasCamera === true,
  };
}

export const parseLiveAudio = (raw: unknown) => base64(raw, MAX_LIVE_AUDIO_BASE64_CHARS, 'Audio chunk');
export const parseLiveFrame = (raw: unknown) => base64(raw, MAX_LIVE_FRAME_BASE64_CHARS, 'Video frame');
export const parseLiveText = (raw: unknown) => boundedText(raw, MAX_LIVE_TEXT_CHARS, 'Message');

export function parseToolResponse(callId: unknown, name: unknown, output: unknown): { callId: string; name: string; output: string } {
  return {
    callId: matching(CALL_ID, 'tool call id')(callId),
    name: matching(/^[A-Za-z0-9_]{1,64}$/, 'tool name')(name),
    output: boundedText(output, MAX_TOOL_OUTPUT_CHARS, 'Tool output', { allowEmpty: true }),
  };
}

export const parseAgentTask = (raw: unknown) => boundedText(raw, MAX_TASK_CHARS, 'Task').trim();

/** Options of `run_flexcrew_task`. Anything but a plain `{ newSession: true }` means the current chat. */
export function parseAgentTaskOptions(raw: unknown): { newSession: boolean } {
  return { newSession: typeof raw === 'object' && raw !== null && (raw as { newSession?: unknown }).newSession === true };
}

export function parseTranscript(
  role: unknown,
  text: unknown,
  modelLabel: unknown
): { role: 'user' | 'assistant'; text: string; modelLabel?: string } {
  if (role !== 'user' && role !== 'assistant') fail('Invalid transcript role.');
  return {
    role: role as 'user' | 'assistant',
    text: boundedText(text, MAX_TRANSCRIPT_CHARS * 4, 'Transcript', { allowEmpty: true }),
    modelLabel: optional(modelLabel, matching(MODEL, 'model label')),
  };
}

export interface CascadeTurnInput {
  text: string;
  attachments?: unknown;
  hasScreenShare: boolean;
  hasCamera: boolean;
}

/** Shape check only; attachments are validated against the session store by `validateExistingAttachments`. */
export function parseCascadeTurn(raw: unknown): CascadeTurnInput {
  const input = record(raw, 'Voice turn');
  return {
    text: boundedText(input.text ?? '', MAX_TASK_CHARS, 'Voice turn', { allowEmpty: true }),
    attachments: input.attachments,
    hasScreenShare: input.hasScreenShare === true,
    hasCamera: input.hasCamera === true,
  };
}

export function parseOfflineModelId(raw: unknown): OfflineVoiceModelId {
  if (typeof raw !== 'string' || !OFFLINE_MODEL_IDS.has(raw)) fail('Unknown offline voice model.');
  return raw as OfflineVoiceModelId;
}

export function parseCrewAction(raw: unknown): CrewActionType {
  if (typeof raw !== 'string' || !CREW_ACTIONS.has(raw as CrewActionType)) fail('Unknown Crew action.');
  return raw as CrewActionType;
}

export function parseScreenSourceId(raw: unknown): string {
  return matching(/^(?:screen|window):[A-Za-z0-9:_-]{1,128}$/, 'screen source')(raw);
}

export const parseQuickPrompt = (raw: unknown) => boundedText(raw, MAX_TASK_CHARS, 'Prompt').trim();

export type CapabilitiesOverride = { engine: 'cascade' } | { engine: 'native-realtime'; provider: 'openai' | 'google' };

export function parseCapabilitiesOverride(raw: unknown): CapabilitiesOverride | undefined {
  if (raw === undefined || raw === null) return undefined;
  const input = record(raw, 'Engine override');
  if (input.engine === 'cascade') return { engine: 'cascade' };
  if (input.engine === 'native-realtime' && (input.provider === 'openai' || input.provider === 'google')) {
    return { engine: 'native-realtime', provider: input.provider };
  }
  fail('Invalid engine override.');
}

/** Longest session name accepted by the call-summary route. */
export const MAX_SESSION_NAME_CHARS = 256;
/** Whole call transcript cap for one summary request (≈ 400 KB of text). */
export const MAX_CALL_SUMMARY_TOTAL_CHARS = 400_000;
/** Longest call duration accepted (one day). */
const MAX_CALL_SECONDS = 24 * 60 * 60;
const SUMMARY_ROLES: ReadonlySet<string> = new Set(['user', 'assistant', 'tool']);

export interface CallSummaryInput {
  sessionName: string;
  entries: CallTranscriptEntry[];
  durationSeconds?: number;
}

/** `voice:summarize-call`: the chat the call belonged to and its captions, bounded per entry and overall. */
export function parseCallSummaryInput(raw: unknown): CallSummaryInput {
  const input = record(raw, 'Call summary request');
  const sessionName = boundedText(input.sessionName, MAX_SESSION_NAME_CHARS, 'Session name');
  if (!Array.isArray(input.entries)) fail('Call transcript must be a list.');
  if (input.entries.length > CALL_SUMMARY_MAX_ENTRIES) fail('Call transcript has too many entries.');
  let total = 0;
  const entries = input.entries.map((rawEntry: unknown): CallTranscriptEntry => {
    const entry = record(rawEntry, 'Transcript entry');
    if (typeof entry.role !== 'string' || !SUMMARY_ROLES.has(entry.role)) fail('Invalid transcript role.');
    const text = boundedText(entry.text, CALL_SUMMARY_MAX_ENTRY_CHARS, 'Transcript entry', { allowEmpty: true });
    total += text.length;
    if (total > MAX_CALL_SUMMARY_TOTAL_CHARS) fail('Call transcript is too large.');
    return { role: entry.role as CallTranscriptEntry['role'], text };
  });
  return { sessionName, entries, durationSeconds: optional(input.durationSeconds, callSeconds) };
}

function callSeconds(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_CALL_SECONDS) fail('Invalid call duration.');
  return value;
}
