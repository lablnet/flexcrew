import type { VoiceTranscriptEntry } from '@flexcrew/core/services/voice/index.js';
import type { TranscriptRole } from './engines/types.js';

/** Most recent entries kept in the live call transcript (older ones are already saved to the chat). */
export const MAX_TRANSCRIPT_ENTRIES = 80;

export interface TranscriptUpdate {
  role: TranscriptRole;
  text: string;
  final: boolean;
  /** Append `text` to the open entry (token deltas) instead of replacing it (cumulative text). */
  appendDelta?: boolean;
}

/**
 * Merge a caption update into the transcript: an open (non-final) entry of the same role is
 * updated in place, otherwise a new entry is appended. Pure; ids/timestamps are injected.
 */
export function applyTranscriptUpdate(
  prev: readonly VoiceTranscriptEntry[],
  update: TranscriptUpdate,
  makeId: () => string,
  nowIso: string
): VoiceTranscriptEntry[] {
  const clean = update.text.trim();
  if (!clean && !update.final) return prev as VoiceTranscriptEntry[];
  const last = prev[prev.length - 1];
  if (last && last.role === update.role && !last.final) {
    const nextText = update.appendDelta ? `${last.text}${update.text}` : clean || last.text;
    return [...prev.slice(0, -1), { ...last, text: nextText.trim(), final: update.final, timestamp: nowIso }];
  }
  if (!clean) return prev as VoiceTranscriptEntry[];
  return [
    ...prev.slice(-MAX_TRANSCRIPT_ENTRIES),
    { id: makeId(), role: update.role, text: clean, final: update.final, timestamp: nowIso },
  ];
}

/** Latest spoken caption (tool notices excluded) for the live caption strip. */
export function latestCaption(transcript: readonly VoiceTranscriptEntry[]): VoiceTranscriptEntry | null {
  for (let i = transcript.length - 1; i >= 0; i--) {
    if (transcript[i]!.role !== 'tool') return transcript[i]!;
  }
  return null;
}
