import { useChatAnnouncements } from './useChatAnnouncements.js';
import { NO_SESSION_ACTIVITY, type SessionActivity } from '../../../shared/sessionActivity.js';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import {
  INITIAL_CALL_STATE,
  isCallSupportedForMode,
  reduceCallState,
  toCallSummaryEntries,
  type VoiceCallResolution,
  type VoiceTranscriptEntry,
} from '@flexcrew/core/services/voice/index.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { callSetupProblem } from '@flexcrew/core/services/voice/readiness.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { callCaptionsEnabled } from '../lib/uiState.js';
import { createLevelStore } from '../lib/voice/levelStore.js';
import {
  connectingStatus,
  createCallEngine,
  isCancelledError,
  type CallEngine,
  type CallEngineEvent,
  type CallMediaProbe,
} from '../lib/voice/engines/index.js';
import { useCallMedia } from './useCallMedia.js';
import { useCallPresenceSync } from './useCallPresenceSync.js';
import { useCallShortcuts } from './useCallShortcuts.js';
import { useCallTranscript } from './useCallTranscript.js';
import { useCrewActionBridge } from './useCrewActionBridge.js';

export interface UseVoiceCallOptions {
  sessionName: string;
  activeModel: string;
  /** Agent mode of the open chat; calls only start where `isCallSupportedForMode` allows. */
  activeMode: AgentMode | string | undefined;
  agentProcessing: boolean;
  pendingApproval: PendingApproval | null;
  preferredInputDeviceId?: string;
  preferredCameraDeviceId?: string;
  /**
   * Voice setting: let the user cut in on a chat-model (Cascade) reply by talking (for headphones).
   * Off by default, so the mic pauses while FlexCrew speaks (it can't hear itself) and Interrupt cuts in.
   */
  interruptBySpeaking?: boolean;
  /** Voice setting: after hanging up, add a short summary note (topics, decisions, follow-ups) to the chat. */
  callSummary?: boolean;
  /** Voice setting: say when another chat finishes or needs the user. */
  announceChats?: boolean;
  /** Which chats are working, waiting or finished (from the host). */
  chatActivity?: SessionActivity;
  /** The title shown for a chat. */
  chatTitle?: (sessionName: string) => string;
  onInterrupt: () => void;
  onOpenSettings: () => void;
}

/** Call-scoped engine override (never changes the user's chat model). */
export type CallEngineOverride = { engine: 'cascade' } | { engine: 'native-realtime'; provider: 'openai' | 'google' };

const MIC_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};

/** Longest call duration the summary route accepts. */
const MAX_CALL_SECONDS = 24 * 60 * 60;

/** How long the "calls unavailable here" notice stays visible. */
const NOTICE_MS = 5000;

function stopTracks(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

function modeLabel(mode: string | undefined): string {
  if (!mode) return 'this';
  return mode === 'build' ? 'Code' : `${mode[0]!.toUpperCase()}${mode.slice(1)}`;
}

/**
 * Ask the host to add a summary of the finished call to the chat it belonged to. Fire-and-forget:
 * the user has already hung up, so a skipped or failed summary is never surfaced as an error.
 */
function requestCallSummary(sessionName: string, transcript: readonly VoiceTranscriptEntry[], startedAt: number): void {
  const entries = toCallSummaryEntries(transcript);
  if (!sessionName || entries.length === 0) return;
  // The host accepts up to one day; a longer call still gets its note.
  const durationSeconds = Math.min(MAX_CALL_SECONDS, Math.max(0, Math.round((Date.now() - startedAt) / 1000)));
  void window.agentApi.summarizeVoiceCall({ sessionName, entries, durationSeconds }).catch(() => {});
}

function startErrorMessage(error: unknown): string {
  if (error instanceof Error && error.name === 'NotAllowedError') {
    return 'Microphone permission denied. Grant access in Settings → Voice or your computer’s privacy settings.';
  }
  return ipcErrorMessage(error, 'Could not start voice call.');
}

/**
 * Interactive Call Mode controller. Orchestrates lifecycle only; transports live in
 * `lib/voice/engines/` (OpenAI Realtime, Gemini Live, Cascade) behind one `CallEngine`
 * interface, and captions / presence / crew actions / shortcuts live in dedicated hooks.
 *
 * Every start gets a generation number and an AbortController. After each await the start
 * re-checks its generation; a superseded start (call ended or restarted meanwhile) releases
 * what it acquired and never touches the current call. Engine events are dropped unless they
 * belong to the current generation.
 */
export function useVoiceCall(options: UseVoiceCallOptions) {
  const { activeModel, agentProcessing, pendingApproval, preferredCameraDeviceId } = options;
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [resolution, setResolution] = useState<VoiceCallResolution | null>(null);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [callState, dispatch] = useReducer(reduceCallState, INITIAL_CALL_STATE);
  const [levels] = useState(createLevelStore);
  const captionsEnabled = useSyncExternalStore(callCaptionsEnabled.subscribe, callCaptionsEnabled.get);
  const { transcript, applyUpdate, clear: clearTranscript } = useCallTranscript();

  const latest = useRef(options);
  latest.current = options;
  const transcriptRef = useRef(transcript);
  transcriptRef.current = transcript;
  /** When the current call started and in which chat (kept across engine-override restarts); null when no call is up. */
  const callStartRef = useRef<{ at: number; sessionName: string } | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const micMutedRef = useRef(false);
  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const engineRef = useRef<CallEngine | null>(null);
  const micRef = useRef<MediaStream | null>(null);

  const media = useCallMedia({
    onLiveFrame: (frame, source) => engineRef.current?.sendFrame(frame, source),
    streamLiveFrames: open && !!resolution && resolution.engine !== 'cascade',
    preferredCameraId: preferredCameraDeviceId,
  });
  const mediaRef = useRef(media);
  mediaRef.current = media;

  const mediaProbe = useMemo<CallMediaProbe>(
    () => ({
      hasScreenShare: () => mediaRef.current.hasScreenShare(),
      hasCamera: () => mediaRef.current.hasCamera(),
      captureSnapshot: () => mediaRef.current.captureSnapshot(),
    }),
    []
  );

  /** Dispose the engine, abort any in-flight start and release the microphone. */
  const releaseEngine = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    engineRef.current?.dispose();
    engineRef.current = null;
    stopTracks(micRef.current);
    micRef.current = null;
    levels.reset();
    setUserSpeaking(false);
  }, [levels]);

  const handleEngineEvent = useCallback(
    (event: CallEngineEvent) => {
      switch (event.type) {
        case 'state':
          dispatch(event.event);
          return;
        case 'transcript':
          applyUpdate(event);
          return;
        case 'user-speaking':
          setUserSpeaking(event.speaking);
          return;
        case 'input-level':
          levels.setInput(micMutedRef.current ? 0 : event.level);
          return;
        case 'output-level':
          levels.setOutput(event.level);
          return;
        case 'barge-in':
          latest.current.onInterrupt();
          return;
      }
    },
    [applyUpdate, levels]
  );

  const endCall = useCallback(() => {
    // Hanging up mid-reply must stop the agent from typing on. Read this before the engine is
    // released; the same Stop as the chat's button keeps the partial reply and the call's messages.
    const stopReply = engineRef.current?.hasActiveReply?.() ?? false;
    // Snapshot what the summary needs before anything is reset; captions stay until the next call.
    const transcriptAtEnd = transcriptRef.current;
    const started = callStartRef.current;
    callStartRef.current = null;
    generationRef.current++;
    dispatch({ type: 'END' });
    releaseEngine();
    if (stopReply) latest.current.onInterrupt();
    // A Flex Pilot task the call started stops with it; one started in the app goes on.
    void window.agentApi.flexPilotCallEnded().catch(() => {});
    // Requested after the Stop so the note lands after the partial reply (the host queues it while
    // the interrupted turn settles).
    // The chat the call started in is passed; the host skips the note if another chat is open now.
    if (started && latest.current.callSummary !== false) {
      requestCallSummary(started.sessionName, transcriptAtEnd, started.at);
    }
    mediaRef.current.stopAllMedia();
    micMutedRef.current = false;
    setOpen(false);
    setMinimized(false);
    setMicMuted(false);
    setResolution(null);
    dispatch({ type: 'RESET' });
  }, [releaseEngine]);

  /** Start (or restart with a call-scoped engine override) Interactive Call Mode. */
  const startCall = useCallback(
    async (override?: CallEngineOverride) => {
      const mode = latest.current.activeMode;
      if (!isCallSupportedForMode(mode)) {
        setNotice(`Voice calls aren't available in ${modeLabel(mode)} mode. Use dictation instead.`);
        return;
      }

      const generation = ++generationRef.current;
      const isCurrent = () => generation === generationRef.current;
      releaseEngine();
      const controller = new AbortController();
      abortRef.current = controller;

      micMutedRef.current = false;
      setNotice(null);
      setOpen(true);
      setMinimized(false);
      setMicMuted(false);
      if (!override) {
        clearTranscript();
        callStartRef.current = { at: Date.now(), sessionName: latest.current.sessionName };
      }
      dispatch({ type: 'START', statusText: 'Preparing voice session…' });

      try {
        const caps = await window.agentApi.getVoiceCapabilities(override);
        if (!isCurrent()) return;
        const res = caps.defaultCallResolution;
        setResolution(res);
        // Say why before the microphone opens, never after the user has spoken into nothing.
        const problem = callSetupProblem(caps);
        if (problem) {
          releaseEngine();
          dispatch({ type: 'ERROR', message: problem.message });
          return;
        }

        const deviceId = latest.current.preferredInputDeviceId;
        const mic = await navigator.mediaDevices.getUserMedia({
          audio: { ...(deviceId ? { deviceId: { ideal: deviceId } } : {}), ...MIC_CONSTRAINTS },
        });
        if (!isCurrent()) {
          stopTracks(mic);
          return;
        }
        micRef.current = mic;

        const engine = createCallEngine(res, {
          api: window.agentApi,
          media: mediaProbe,
          sessionName: () => latest.current.sessionName,
          interruptBySpeaking: () => latest.current.interruptBySpeaking ?? false,
        });
        engineRef.current = engine;
        dispatch({ type: 'START', statusText: connectingStatus(res) });
        await engine.start(mic, { emit: (event) => { if (isCurrent()) handleEngineEvent(event); } }, controller.signal);
      } catch (e: unknown) {
        // A superseded start has already been cleaned up by whoever superseded it.
        if (!isCurrent() || isCancelledError(e)) return;
        releaseEngine();
        dispatch({ type: 'ERROR', message: startErrorMessage(e) });
      }
    },
    [clearTranscript, handleEngineEvent, mediaProbe, releaseEngine]
  );

  const toggleMute = useCallback(() => {
    const next = !micMutedRef.current;
    micMutedRef.current = next;
    setMicMuted(next);
    for (const track of micRef.current?.getAudioTracks() ?? []) track.enabled = !next;
    engineRef.current?.setMuted(next);
    if (next) levels.setInput(0);
  }, [levels]);

  /** Send a quick typed message while staying on the voice call. */
  const sendTextDuringCall = useCallback(
    (text: string) => {
      const clean = text.trim();
      const engine = engineRef.current;
      if (!clean || !openRef.current || !engine) return;
      applyUpdate({ role: 'user', text: clean, final: true });
      engine.sendText(clean);
    },
    [applyUpdate]
  );

  /** Capture a fresh high-res frame from the active screen share or camera and ask about it immediately. */
  const snapAndAsk = useCallback(
    async (prompt = 'Look at what I am currently showing you and describe or help with it.') => {
      const engine = engineRef.current;
      if (!engine || !openRef.current) return;
      const snap = mediaRef.current.captureSnapshot();
      if (!snap) return;
      const generation = generationRef.current;
      applyUpdate({ role: 'user', text: `[Shared ${snap.source} snapshot] ${prompt}`, final: true });
      try {
        await engine.askAboutFrame(snap.frame, snap.source, prompt);
      } catch (e: unknown) {
        if (generation === generationRef.current) {
          dispatch({ type: 'ERROR', message: ipcErrorMessage(e, 'Could not share the snapshot.') });
        }
      }
    },
    [applyUpdate]
  );

  /** Send buffered Cascade speech for transcription right now. */
  const flushSpeechNow = useCallback(() => engineRef.current?.flushSpeechNow?.(), []);

  /** Stop FlexCrew mid-reply (Interrupt button / Space) and listen right away. */
  const interruptSpeech = useCallback(() => engineRef.current?.interrupt?.(), []);
  // Live engines interrupt by voice natively; only Cascade needs the button, while it's answering.
  const canInterrupt =
    open && resolution?.engine === 'cascade' && (callState.phase === 'speaking' || callState.phase === 'thinking');

  const setCaptionsEnabled = useCallback((enabled: boolean) => callCaptionsEnabled.set(enabled), []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const openVoiceSettings = useCallback(() => latest.current.onOpenSettings(), []);

  // Refresh the Cascade badge when the user switches the chat model mid-call (engine stays up).
  useEffect(() => {
    if (!open || !activeModel || resolution?.engine !== 'cascade' || resolution.chatModel === activeModel) return;
    const generation = generationRef.current;
    void window.agentApi
      .getVoiceCapabilities({ engine: 'cascade' })
      .then((caps) => {
        if (generation === generationRef.current) setResolution(caps.defaultCallResolution);
      })
      .catch(() => {});
  }, [open, activeModel, resolution]);

  // Reflect pending approvals inside the call state machine.
  const approvalPendingRef = useRef(callState.approvalPending);
  approvalPendingRef.current = callState.approvalPending;

  useChatAnnouncements({
    enabled: open && options.announceChats !== false,
    activity: options.chatActivity ?? NO_SESSION_ACTIVITY,
    callChat: options.sessionName,
    titleOf: options.chatTitle ?? (name => name),
    // Only while listening: not mid-reply, not while a tool or an approval is on screen.
    quiet: callState.phase === 'listening' && !userSpeaking,
    announce: text => engineRef.current?.announce?.(text) ?? false,
  });
  useEffect(() => {
    if (!open) return;
    if (pendingApproval) dispatch({ type: 'APPROVAL_NEEDED', label: 'Approval required to continue' });
    else if (approvalPendingRef.current) dispatch({ type: 'APPROVAL_RESOLVED' });
  }, [open, pendingApproval]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useCallShortcuts({
    enabled: open && !minimized,
    isPickerOpen: () => mediaRef.current.pickerOpen,
    onMinimize: () => setMinimized(true),
    onToggleMute: toggleMute,
    onInterrupt: canInterrupt ? interruptSpeech : undefined,
  });

  useCallPresenceSync({
    open,
    phase: callState.phase,
    statusText: callState.statusText,
    micMuted,
    cameraEnabled: media.cameraEnabled,
    screenShareEnabled: media.screenShareEnabled,
    levels,
  });

  useCrewActionBridge({
    'start-call': () => {
      if (!openRef.current) void startCall();
      else setMinimized(false);
    },
    'toggle-mute': () => {
      if (openRef.current) toggleMute();
    },
    'toggle-screen': () => {
      if (!openRef.current) return;
      setMinimized(false);
      void mediaRef.current.openScreenPicker();
    },
    'end-call': () => {
      if (openRef.current) endCall();
    },
    // The Crew's own settings button opens the Desktop Crew page, not Voice.
    'open-settings': () => dispatchAppCommand({ type: 'open-settings', section: 'crew' }),
  });

  // Unmount: invalidate any pending start and release hardware.
  useEffect(
    () => () => {
      generationRef.current++;
      releaseEngine();
    },
    [releaseEngine]
  );

  return {
    open,
    minimized,
    setMinimized,
    micMuted,
    captionsEnabled,
    setCaptionsEnabled,
    transcriptOpen,
    setTranscriptOpen,
    resolution,
    transcript,
    levels,
    userSpeaking,
    callState,
    agentProcessing,
    media,
    notice,
    dismissNotice,
    startCall,
    endCall,
    toggleMute,
    flushSpeechNow,
    canInterrupt,
    interruptSpeech,
    sendTextDuringCall,
    snapAndAsk,
    openVoiceSettings,
  };
}

export type VoiceCallController = ReturnType<typeof useVoiceCall>;
