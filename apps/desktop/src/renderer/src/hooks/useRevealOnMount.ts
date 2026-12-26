import { useEffect, useRef } from 'react';
import { shouldTakeFocus } from '../lib/focusRules.js';
import { smoothScroll } from '../lib/accessibility/accessibilityController.js';

/**
 * Brings a newly shown element into view and moves keyboard focus to it, so a prompt that
 * appears at the end of a conversation is seen and can be answered from the keyboard. Focus
 * moves only from nowhere or from the same conversation (`data-prompt-surface`), and never
 * while the user is typing (a message can be written while the agent works).
 */
export function useRevealOnMount<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: smoothScroll() });
    const surface = ref.current?.closest('[data-prompt-surface]') ?? null;
    if (shouldTakeFocus(document.activeElement, surface)) ref.current?.focus({ preventScroll: true });
  }, []);
  return ref;
}
