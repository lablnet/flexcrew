import { useEffect, useMemo, useRef } from 'react';
import {
  matchesPushToTalkDown,
  matchesPushToTalkUp,
  parsePushToTalkCombo,
} from '../lib/voice/pushToTalk.js';

interface UsePushToTalkOptions {
  enabled: boolean;
  shortcut?: string;
  listening: boolean;
  onStart: () => void;
  onStop: () => void;
}

/**
 * Hold-to-speak Push-to-Talk keyboard binding (defaults to Option+Space / Alt+Space).
 * Starts dictation on keydown and stops + flushes transcription cleanly on keyup.
 */
export function usePushToTalk({
  enabled,
  shortcut = 'Alt+Space',
  listening,
  onStart,
  onStop,
}: UsePushToTalkOptions): void {
  const combo = useMemo(() => parsePushToTalkCombo(shortcut), [shortcut]);
  const holdingRef = useRef(false);
  const listeningRef = useRef(listening);
  listeningRef.current = listening;

  const callbacksRef = useRef({ onStart, onStop });
  callbacksRef.current = { onStart, onStop };

  useEffect(() => {
    if (!enabled || !combo) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (holdingRef.current || listeningRef.current) return;
      if (!matchesPushToTalkDown(event, combo)) return;
      event.preventDefault();
      holdingRef.current = true;
      callbacksRef.current.onStart();
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (!holdingRef.current) return;
      if (!matchesPushToTalkUp(event, combo)) return;
      holdingRef.current = false;
      callbacksRef.current.onStop();
    };

    const handleBlur = () => {
      if (!holdingRef.current) return;
      holdingRef.current = false;
      callbacksRef.current.onStop();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [enabled, combo]);
}
