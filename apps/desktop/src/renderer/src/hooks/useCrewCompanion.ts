import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { CREW_APPROVAL_ARM_DELAY_MS, type CrewApprovalChoice } from '@flexcrew/core/services/crew/index.js';
import type { PresenceApprovalSummary, VoicePresenceSnapshot } from '@flexcrew/core/services/voice/index.js';
import { approvalTypeLabel } from '../lib/approvals.js';
import { useComposerDictation } from './useComposerDictation.js';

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
  moreApprovals: 0,
  chats: { running: 0, waiting: 0, finished: 0 },
  flexPilot: null,
  crewVisible: true,
  updatedAt: Date.now(),
};

/** Short, user-facing text for a rejected Crew approval answer (IPC errors carry a technical prefix). */
function approvalErrorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const message = raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '').trim();
  return message || 'Could not answer this approval. Open FlexCrew to review it.';
}

/**
 * Approval answering for the Crew bubble. Buttons arm only after the approval has been on screen for
 * `CREW_APPROVAL_ARM_DELAY_MS` (the host enforces the same delay), busy/error state resets whenever
 * a different approval is shown, and whether answering is offered at all comes from the host-computed
 * `crewCanAnswer` flag.
 */
function useCrewApproval(approval: PresenceApprovalSummary | null) {
  const approvalId = approval?.id ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    setError(null);
    setArmed(false);
    if (!approvalId) return;
    const timer = setTimeout(() => setArmed(true), CREW_APPROVAL_ARM_DELAY_MS);
    return () => clearTimeout(timer);
  }, [approvalId]);

  const resolve = useCallback(
    async (choice: CrewApprovalChoice) => {
      const api = window.crewApi;
      if (!approvalId || !api || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError(null);
      try {
        await api.resolveApproval(approvalId, choice);
      } catch (err) {
        setError(approvalErrorText(err));
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [approvalId]
  );

  return {
    approval,
    typeLabel: approval ? approvalTypeLabel(approval.type) : '',
    canAnswer: !!approval?.crewCanAnswer,
    busy,
    error,
    /** "Allow once" waits for the arm delay; "Deny" never does because it only takes power away. */
    allowDisabled: busy || !armed,
    denyDisabled: busy,
    allowOnce: () => void resolve('once'),
    deny: () => void resolve('deny'),
  };
}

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

  const approval = useCrewApproval(presence.pendingApproval);

  const promptInputRef = useRef<HTMLInputElement>(null);
  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const lastScreenRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const api = window.crewApi;
    if (!api) return;
    void api.getState().then(({ presence: initial }) => setPresence(initial));
    return api.onPresenceUpdate((next) => setPresence(next));
  }, []);

  // Dictated phrases open the quick prompt so the user sees what will be sent.
  const setDictatedPrompt = useCallback((next: string) => {
    setPromptOpen(true);
    setPromptText(next);
  }, []);
  // The crew window has no voice preferences of its own, so dictation uses the default microphone.
  const dictation = useComposerDictation({
    fieldRef: promptInputRef,
    value: promptText,
    setValue: setDictatedPrompt,
    disabled: sending,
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

  /** Drag was interrupted (pointer cancelled or capture lost): end it without toggling. */
  const onPointerCancel = useCallback(() => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (movedRef.current) void window.crewApi?.snapPosition();
    movedRef.current = false;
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

  const sendingRef = useRef(false);
  const submitQuickPrompt = useCallback(async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    try {
      // Wait for the last dictated phrase so it is sent rather than left in the next prompt.
      const clean = (await dictation.finish()).trim();
      if (!clean) return;
      setPromptText('');
      await window.crewApi?.sendQuickPrompt(clean);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }, [dictation]);

  return {
    presence,
    approval,
    expanded,
    setExpanded,
    promptOpen,
    setPromptOpen,
    promptText,
    setPromptText,
    sending,
    dictation,
    promptInputRef,
    setInteractive,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    submitQuickPrompt,
    focusMain: () => void window.crewApi?.focusMain(),
    hide: () => void window.crewApi?.hide(),
    startCall: () => void window.crewApi?.triggerAction('start-call'),
    toggleMute: () => void window.crewApi?.triggerAction('toggle-mute'),
    toggleScreen: () => void window.crewApi?.triggerAction('toggle-screen'),
    endCall: () => void window.crewApi?.triggerAction('end-call'),
    openSettings: () => void window.crewApi?.triggerAction('open-settings'),
    stopFlexPilot: () => void window.crewApi?.triggerAction('stop-flex-pilot'),
    openFlexPilot: () => void window.crewApi?.triggerAction('open-flex-pilot'),
  };
}
