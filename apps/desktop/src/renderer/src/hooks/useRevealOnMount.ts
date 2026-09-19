import { useEffect, useRef } from 'react';
import { isTypingTarget } from '../lib/focusRules.js';

/**
 * Brings a newly shown element into view and moves keyboard focus to it, so a prompt that
 * appears at the end of a conversation is seen and can be answered from the keyboard. Focus
 * stays put while the user is typing (a message can be written while the agent works).
 */
export function useRevealOnMount<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (!isTypingTarget(document.activeElement)) ref.current?.focus({ preventScroll: true });
  }, []);
  return ref;
}
