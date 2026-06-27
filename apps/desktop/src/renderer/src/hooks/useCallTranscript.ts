import { useCallback, useState } from 'react';
import type { VoiceTranscriptEntry } from '@flexcrew/core/services/voice/index.js';
import { applyTranscriptUpdate, type TranscriptUpdate } from '../lib/voice/callTranscript.js';

function makeTranscriptId(): string {
  return `vt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Live call captions/transcript state. */
export function useCallTranscript() {
  const [transcript, setTranscript] = useState<VoiceTranscriptEntry[]>([]);

  const applyUpdate = useCallback((update: TranscriptUpdate) => {
    setTranscript((prev) => applyTranscriptUpdate(prev, update, makeTranscriptId, new Date().toISOString()));
  }, []);

  const clear = useCallback(() => setTranscript([]), []);

  return { transcript, applyUpdate, clear };
}
