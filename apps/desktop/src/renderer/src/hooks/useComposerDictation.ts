import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { useSpeechInput } from '@flexcrew/client/hooks/useSpeechInput.js';
import { useVoiceCallLauncher } from '../contexts/VoiceCallContext.js';
import { insertAtCaret, readSelection, type TextSelection } from '../lib/voice/caretInsertion.js';
import { useDesktopDictation } from './useDesktopDictation.js';
import { usePushToTalk } from './usePushToTalk.js';
import { useVoiceSetup } from './useVoiceSetup.js';
import type { VoiceSetupAction, VoiceSetupProblem } from '@flexcrew/core/services/voice/readiness.js';

type TextField = HTMLTextAreaElement | HTMLInputElement;

export interface UseComposerDictationOptions {
  /** Field dictation inserts into (caret-aware); also used for Push-to-Talk routing. */
  fieldRef: RefObject<TextField | null>;
  value: string;
  setValue: (next: string) => void;
  /** Composer is busy/unavailable: dictation cannot start (an active session can still be stopped). */
  disabled?: boolean;
  /** Grow the field to fit dictated text, up to this height in px. */
  autoResizeMaxPx?: number;
  /** Allow the Push-to-Talk shortcut for this composer (default true). */
  pushToTalk?: boolean;
  /** Stop by itself after one spoken request, transcribed early in the pause at its end (the Flex Pilot bar). */
  oneRequest?: boolean;
}

/** Props for `VoiceInputButton`. */
export interface DictationButtonProps {
  listening: boolean;
  transcribing: boolean;
  level: number;
  supported: boolean;
  disabled: boolean;
  onToggle: () => void;
}

/** Props for `DictationStatusStrip`. */
export interface DictationStripProps {
  listening: boolean;
  transcribing: boolean;
  interimText: string;
  error: string | null;
  onDismissError: () => void;
  /** Voice cannot work yet (checked before recording); shown with buttons that fix it. */
  setup?: VoiceSetupProblem | null;
  onSetupAction?: (action: VoiceSetupAction) => void;
  onDismissSetup?: () => void;
}

/**
 * One dictation binding for every composer (main chat, Finance, Side Chat, Desktop Crew):
 * the user's chosen microphone, caret-aware insertion, Push-to-Talk, and status/error props.
 *
 * Insertion computes the next value outside React updaters from the latest value, then
 * restores the caret and auto-size in a layout effect once React has rendered that value.
 */
export function useComposerDictation({
  fieldRef,
  value,
  setValue,
  disabled = false,
  autoResizeMaxPx,
  pushToTalk = true,
  oneRequest = false,
}: UseComposerDictationOptions) {
  const { callOpen, pushToTalkKey, inputDeviceId } = useVoiceCallLauncher();
  const adapter = useDesktopDictation(inputDeviceId || undefined, oneRequest);

  // Latest composed value, ahead of React when several phrases land before a render.
  const valueRef = useRef(value);
  const renderedRef = useRef(value);
  if (renderedRef.current !== value) {
    renderedRef.current = value;
    valueRef.current = value;
  }
  const pendingCaretRef = useRef<number | null>(null);
  const setValueRef = useRef(setValue);
  setValueRef.current = setValue;

  const insertTranscript = useCallback(
    (chunk: string, isFinal: boolean) => {
      if (!isFinal || !chunk.trim()) return;
      const current = valueRef.current;
      const pending = pendingCaretRef.current;
      const selection: TextSelection | null =
        pending !== null ? { start: pending, end: pending } : readSelection(fieldRef.current, current);
      const { next, caret } = insertAtCaret(current, chunk, selection);
      valueRef.current = next;
      pendingCaretRef.current = caret;
      setValueRef.current(next);
    },
    [fieldRef]
  );

  useLayoutEffect(() => {
    const caret = pendingCaretRef.current;
    const el = fieldRef.current;
    if (caret === null || !el || el.value !== value) return;
    pendingCaretRef.current = null;
    if (document.activeElement === el) el.setSelectionRange(caret, caret);
    if (autoResizeMaxPx) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, autoResizeMaxPx)}px`;
    }
  }, [value, fieldRef, autoResizeMaxPx]);

  const speech = useSpeechInput({ adapter, onTranscript: insertTranscript });
  const { listening, stop } = speech;
  const setup = useVoiceSetup();
  const { ensureReady } = setup;
  const { start: startSpeech } = speech;

  /** Opens the microphone only when the host can turn speech into text; otherwise explains why first. */
  const startChecked = useCallback(async () => {
    if (await ensureReady('dictation')) startSpeech();
  }, [ensureReady, startSpeech]);

  /** Stop dictation (if any), wait for the last phrase, and return the final composed text. */
  const finish = useCallback(async (): Promise<string> => {
    await stop();
    return valueRef.current;
  }, [stop]);

  usePushToTalk({
    enabled: pushToTalk && speech.supported && !disabled && !callOpen,
    shortcut: pushToTalkKey,
    listening,
    fieldRef,
    onStart: () => void startChecked(),
    onStop: () => void stop(),
  });

  const button: DictationButtonProps = {
    listening,
    transcribing: speech.transcribing,
    level: speech.level,
    supported: speech.supported,
    // A busy composer must still let the user stop an active dictation.
    disabled: disabled && !listening,
    onToggle: () => (listening ? speech.toggle() : void startChecked()),
  };

  const strip: DictationStripProps = {
    listening,
    transcribing: speech.transcribing,
    interimText: speech.interimText,
    error: speech.error,
    onDismissError: speech.clearError,
    setup: setup.problem,
    onSetupAction: setup.runAction,
    onDismissSetup: setup.dismiss,
  };

  /** `cancel` stops listening at once and drops what was not transcribed yet (nothing more is sent). */
  return { listening, finish, button, strip, start: speech.start, cancel: speech.abort };
}

export type ComposerDictation = ReturnType<typeof useComposerDictation>;
