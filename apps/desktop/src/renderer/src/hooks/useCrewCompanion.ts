import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { VoicePresenceSnapshot } from '@flexcrew/core/services/voice/index.js';
import { useSpeechInput } from '@flexcrew/client/hooks/useSpeechInput.js';
import { createElectronDictationAdapter } from './useDesktopDictation.js';

const DEFAULT_PRESENCE: VoicePresenceSnapshot = {
  mood: 'idle',
  statusText: 'Ready',
  callActive: false,
  callPhase: 'idle',
  micMuted: false,
  cameraEnabled: false,
  screenShareEnabled: false,
  inputLevel: 0,
  outputLevel: 0,
  activeMode: 'cowork',
  sessionName: 'default',
  modelLabel: '',
  crewCharacterId: 'spark',
  pendingApproval: null,
  updatedAt: Date.now(),
};

/**
 * Headless state & IPC controller for the floating Desktop Crew companion window.
 * Manages transparent click-through hit-testing, smooth dragging, live presence updates,
 * and quick dictate/prompt/call controls.
 */
export function useCrewCompanion() {
  const [presence, setPresence] = useState<VoicePresenceSnapshot>(DEFAULT_PRESENCE);
  const [expanded, setExpanded] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptText, setPromptText] = useState('');
  const [sending, setSending] = useState(false);

  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const lastScreenRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const api = window.crewApi;
    if (!api) return;
    void api.getState().then(({ presence: initial }) => setPresence(initial));
    return api.onPresenceUpdate((next) => setPresence(next));
  }, []);

  const dictationAdapter = useMemo(() => {
    if (typeof window === 'undefined' || !window.crewApi?.transcribeAudio) return null;
    return createElectronDictationAdapter({
      transcribeAudio: (input) => window.crewApi!.transcribeAudio(input),
    });
  }, []);

  const dictation = useSpeechInput({
    adapter: dictationAdapter,
    onTranscript: (chunk, isFinal) => {
      if (!isFinal || !chunk.trim()) return;
      setPromptOpen(true);
      setPromptText((prev) => (prev.trim() ? `${prev.trimEnd()} ${chunk.trim()}` : chunk.trim()));
    },
  });

  const setInteractive = useCallback((interactive: boolean) => {
    void window.crewApi?.setInteractive(interactive);
  }, []);

  const onPointerDown = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    draggingRef.current = true;
    movedRef.current = false;
    lastScreenRef.current = { x: event.screenX, y: event.screenY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);

  const onPointerMove = useCallback((event: PointerEvent<HTMLElement>) => {
    if (!draggingRef.current) return;
    const dx = event.screenX - lastScreenRef.current.x;
    const dy = event.screenY - lastScreenRef.current.y;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      movedRef.current = true;
      lastScreenRef.current = { x: event.screenX, y: event.screenY };
      void window.crewApi?.moveBy(dx, dy);
    }
  }, []);

  const onPointerUp = useCallback((event: PointerEvent<HTMLElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* ignore */ }
    if (!movedRef.current) {
      setExpanded((prev) => !prev);
    } else {
      void window.crewApi?.snapPosition();
    }
  }, []);

  const submitQuickPrompt = useCallback(async () => {
    const clean = promptText.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      if (dictation.listening) dictation.stop();
      setPromptText('');
      await window.crewApi?.sendQuickPrompt(clean);
    } finally {
      setSending(false);
    }
  }, [dictation, promptText, sending]);

  return {
    presence,
    expanded,
    setExpanded,
    promptOpen,
    setPromptOpen,
    promptText,
    setPromptText,
    sending,
    dictation,
    setInteractive,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    submitQuickPrompt,
    focusMain: () => void window.crewApi?.focusMain(),
    hide: () => void window.crewApi?.hide(),
    startCall: () => void window.crewApi?.triggerAction('start-call'),
    toggleMute: () => void window.crewApi?.triggerAction('toggle-mute'),
    toggleScreen: () => void window.crewApi?.triggerAction('toggle-screen'),
    endCall: () => void window.crewApi?.triggerAction('end-call'),
    openSettings: () => void window.crewApi?.triggerAction('open-settings'),
  };
}
