import { useEffect, useRef, useState } from 'react';
import { announcementFor, type AnnouncedTurnState } from '../lib/accessibility/turnAnnouncements.js';

/** How long an announcement stays in the live region; clearing it lets the same sentence be read again. */
const CLEAR_AFTER_MS = 4000;

/**
 * The sentence the screen reader should hear about the open chat, or ''. Watches the open chat's
 * turn and asks `announcementFor` whether the change is worth saying. Off when `enabled` is false.
 */
export function useTurnAnnouncements(state: AnnouncedTurnState, enabled: boolean): string {
  const previous = useRef(state);
  const [message, setMessage] = useState('');
  const { chat, processing, replies, approvalId, questionId } = state;

  useEffect(() => {
    const next = { chat, processing, replies, approvalId, questionId };
    const sentence = enabled ? announcementFor(previous.current, next) : null;
    previous.current = next;
    if (!sentence) return;
    setMessage(sentence);
    const timer = window.setTimeout(() => setMessage(''), CLEAR_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [chat, processing, replies, approvalId, questionId, enabled]);

  return message;
}
