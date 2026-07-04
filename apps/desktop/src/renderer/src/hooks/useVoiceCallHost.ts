import { useEffect, useMemo, useRef } from 'react';
import type { VoiceCallLauncher } from '../contexts/VoiceCallContext.js';
import { useAppCommands } from './useAppCommands.js';
import { useVoiceCall, type UseVoiceCallOptions } from './useVoiceCall.js';

export interface VoiceCallHostOptions extends UseVoiceCallOptions {
  pushToTalkKey: string;
  inputDeviceId: string;
  toggleCrew: () => void;
  /** Reports whether the full-screen call view covers the app (rarely changes). */
  onCoveringChange: (covering: boolean) => void;
}

/**
 * Owns the call controller for `VoiceCallProvider`, so call state and level updates re-render
 * only the provider subtree, never App. Exposes the launcher context value composers use.
 */
export function useVoiceCallHost({ pushToTalkKey, inputDeviceId, toggleCrew, onCoveringChange, ...callOptions }: VoiceCallHostOptions) {
  const call = useVoiceCall(callOptions);
  const { startCall, open, minimized } = call;

  useAppCommands((command) => {
    if (command.type === 'start-voice-call') void startCall();
  });

  const covering = open && !minimized;
  const onCoveringChangeRef = useRef(onCoveringChange);
  onCoveringChangeRef.current = onCoveringChange;
  useEffect(() => onCoveringChangeRef.current(covering), [covering]);

  const launcher = useMemo<VoiceCallLauncher>(
    () => ({ callOpen: open, pushToTalkKey, inputDeviceId, startCall: () => void startCall(), toggleCrew }),
    [open, pushToTalkKey, inputDeviceId, startCall, toggleCrew]
  );

  return { call, launcher };
}
