import { useCallback, useState } from 'react';
import { useMessageQueueApi } from '@flexcrew/ui';
import { forwardNoteMessage, type SessionNote } from '@flexcrew/core/services/sessions/sessionDirectory.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/**
 * Actions on messages other chats left for the open chat. A note never reaches the assistant by
 * itself: "Send to assistant" is the user sending an ordinary message (the note fenced and marked
 * as not theirs) through the queue. The host removes notes and applies the setting.
 */
export function useSessionNotes() {
  const queue = useMessageQueueApi();
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'That did not work. Try again.'));
    }
  }, []);

  return {
    error,
    dismiss: useCallback((note: SessionNote) => void call(() => window.agentApi.dismissSessionNote(note.id)), [call]),
    pass: useCallback((note: SessionNote) => {
      if (queue.submit(forwardNoteMessage(note))) void call(() => window.agentApi.dismissSessionNote(note.id));
    }, [queue, call]),
    block: useCallback(() => void call(() => window.agentApi.setSessionNotesBlocked(true)), [call]),
  };
}
