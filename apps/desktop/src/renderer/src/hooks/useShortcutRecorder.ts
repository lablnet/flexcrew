import { useCallback, useEffect, useMemo, useState } from 'react';
import { acceleratorKeyCaps, captureAccelerator, isMacPlatform } from '../lib/shortcuts/accelerator.js';

interface UseShortcutRecorderOptions {
  value: string;
  onChange: (accelerator: string) => void;
  /** Reject shortcuts without Alt/Ctrl/Cmd (used for Push-to-Talk). */
  requireModifier?: boolean;
}

/**
 * Headless "press the keys you want" recorder for keyboard shortcut settings.
 * While recording, the next valid key combination replaces the value; Escape cancels.
 */
export function useShortcutRecorder({ value, onChange, requireModifier = false }: UseShortcutRecorderOptions) {
  const isMac = useMemo(isMacPlatform, []);
  const [recording, setRecording] = useState(false);
  const [hint, setHint] = useState('');

  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const result = captureAccelerator(event, { isMac, requireModifier });
      if (result.kind === 'pending') return;
      if (result.kind === 'invalid') {
        setHint(result.reason);
        return;
      }
      if (result.kind === 'accelerator') onChange(result.value);
      setHint('');
      setRecording(false);
    };
    // Capture phase so global shortcuts (and Push-to-Talk itself) don't fire while recording.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recording, isMac, requireModifier, onChange]);

  const start = useCallback(() => {
    setHint('');
    setRecording(true);
  }, []);

  const cancel = useCallback(() => {
    setHint('');
    setRecording(false);
  }, []);

  const clear = useCallback(() => {
    setHint('');
    setRecording(false);
    onChange('');
  }, [onChange]);

  return {
    recording,
    hint,
    keyCaps: acceleratorKeyCaps(value, isMac),
    start,
    cancel,
    clear,
  };
}
