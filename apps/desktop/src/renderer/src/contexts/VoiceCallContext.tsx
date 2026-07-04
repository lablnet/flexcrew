import { createContext, useContext } from 'react';
import { isCallSupportedForMode } from '@flexcrew/core/services/voice/index.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';

/** What composers need from the call host: launch a call, open the crew, and dictation preferences. */
export interface VoiceCallLauncher {
  callOpen: boolean;
  pushToTalkKey: string;
  inputDeviceId: string;
  startCall: () => void;
  toggleCrew: () => void;
}

export const VoiceCallLauncherContext = createContext<VoiceCallLauncher | null>(null);

/** Launcher for composers; `callSupported` is false outside vetted modes (and outside the main window). */
export function useVoiceCallLauncher(mode?: AgentMode | string) {
  const ctx = useContext(VoiceCallLauncherContext);
  return {
    callOpen: ctx?.callOpen ?? false,
    callSupported: Boolean(ctx) && isCallSupportedForMode(mode),
    pushToTalkKey: ctx?.pushToTalkKey ?? 'Alt+Space',
    inputDeviceId: ctx?.inputDeviceId ?? '',
    startCall: ctx?.startCall ?? (() => {}),
    toggleCrew: ctx?.toggleCrew ?? (() => {}),
  };
}
