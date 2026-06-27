import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { getPushToTalkRegistry, parsePushToTalkCombo } from '../lib/voice/pushToTalk.js';

interface UsePushToTalkOptions {
  enabled: boolean;
  shortcut?: string;
  listening: boolean;
  /** Field the shortcut dictates into; used to route presses to the focused/visible composer. */
  fieldRef: RefObject<HTMLElement | null>;
  onStart: () => void;
  onStop: () => void;
}

/** Whether an element is rendered (not inside a hidden page or `display: none`). */
function isVisible(el: HTMLElement | null): boolean {
  return !!el && el.isConnected && el.getClientRects().length > 0;
}

/**
 * Hold-to-speak Push-to-Talk binding (defaults to Option+Space / Alt+Space).
 * Registers this composer with the shared window registry instead of adding its own key
 * listeners; disabling or unmounting while the key is held stops dictation.
 */
export function usePushToTalk({
  enabled,
  shortcut = 'Alt+Space',
  listening,
  fieldRef,
  onStart,
  onStop,
}: UsePushToTalkOptions): void {
  const combo = useMemo(() => parsePushToTalkCombo(shortcut), [shortcut]);
  const latest = useRef({ listening, onStart, onStop });
  latest.current = { listening, onStart, onStop };

  useEffect(() => {
    if (!enabled || !combo) return;
    return getPushToTalkRegistry().register({
      combo,
      canStart: () => !latest.current.listening && isVisible(fieldRef.current),
      hasFocus: () => !!fieldRef.current && document.activeElement === fieldRef.current,
      onStart: () => latest.current.onStart(),
      onStop: () => latest.current.onStop(),
    });
  }, [enabled, combo, fieldRef]);
}
