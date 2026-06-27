import type { VoiceCallPhase } from '@flexcrew/core/services/voice/types.js';
import type { VoicePresencePatch } from '../../shared/types/voice.js';

/** Call phases a renderer may report; anything else is rejected. */
const CALL_PHASES: ReadonlySet<VoiceCallPhase> = new Set<VoiceCallPhase>([
  'idle',
  'connecting',
  'listening',
  'thinking',
  'tool_running',
  'awaiting_approval',
  'speaking',
  'error',
  'ending',
]);

const BOOLEAN_KEYS = [
  'callActive',
  'dictating',
  'micMuted',
  'cameraEnabled',
  'screenShareEnabled',
  'hasError',
] as const satisfies ReadonlyArray<keyof VoicePresencePatch>;

const LEVEL_KEYS = ['inputLevel', 'outputLevel'] as const satisfies ReadonlyArray<keyof VoicePresencePatch>;

/** Longest call status line shown on the orb / Crew bubble. */
export const MAX_CALL_STATUS_CHARS = 120;

/**
 * Validate an untrusted presence patch from a renderer and return a clean copy.
 *
 * Only call telemetry keys are accepted; host-owned fields (`pendingApproval`, `activeMode`,
 * `sessionName`, `crewVisible`, …) and unknown keys — including `__proto__`/`constructor` — are
 * dropped because they are never read from the input. Wrong types for accepted keys throw so a
 * broken renderer fails loudly instead of corrupting shared state. Levels are clamped to 0..1.
 */
export function sanitizePresencePatch(raw: unknown): VoicePresencePatch {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Presence update must be an object.');
  }
  const input = raw as Record<string, unknown>;
  const own = (key: string) => Object.prototype.hasOwnProperty.call(input, key);
  const patch: VoicePresencePatch = {};

  for (const key of BOOLEAN_KEYS) {
    if (!own(key)) continue;
    const value = input[key];
    if (typeof value !== 'boolean') throw new Error(`Presence field ${key} must be a boolean.`);
    patch[key] = value;
  }

  for (const key of LEVEL_KEYS) {
    if (!own(key)) continue;
    const value = input[key];
    if (typeof value !== 'number' || Number.isNaN(value)) throw new Error(`Presence field ${key} must be a number.`);
    patch[key] = Math.min(1, Math.max(0, value));
  }

  if (own('callPhase')) {
    const value = input.callPhase;
    if (typeof value !== 'string' || !CALL_PHASES.has(value as VoiceCallPhase)) {
      throw new Error('Presence field callPhase is not a known call phase.');
    }
    patch.callPhase = value as VoiceCallPhase;
  }

  if (own('callStatusText')) {
    const value = input.callStatusText;
    if (typeof value !== 'string') throw new Error('Presence field callStatusText must be a string.');
    // Strip control characters so the bubble cannot be used to inject layout-breaking text.
    patch.callStatusText = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_CALL_STATUS_CHARS);
  }

  return patch;
}
