import { useCallback, useRef, useState } from 'react';
import {
  callSetupProblem, dictationSetupProblem, type VoiceSetupAction, type VoiceSetupProblem,
} from '@flexcrew/core/services/voice/readiness.js';
import { dispatchAppCommand } from '../lib/appCommands.js';

export type VoiceUse = 'dictation' | 'call';

/**
 * Checks with the host that voice can work before the microphone opens, and runs the setup actions
 * the user is offered when it cannot. Used by every composer's dictation and by the call button.
 *
 * A window without the main agent API (the Desktop Crew) cannot ask, so its check always passes and
 * a missing backend is still reported after recording, as before.
 */
export function useVoiceSetup() {
  const [problem, setProblem] = useState<VoiceSetupProblem | null>(null);
  // Only the newest check may set the problem: a slow answer to an older click must not reopen it.
  const latest = useRef(0);

  /** True when `use` can start now; otherwise shows the problem and returns false. */
  const ensureReady = useCallback(async (use: VoiceUse): Promise<boolean> => {
    const api = typeof window === 'undefined' ? undefined : window.agentApi;
    if (!api?.getVoiceCapabilities) return true;
    const ticket = ++latest.current;
    try {
      const capabilities = await api.getVoiceCapabilities();
      const found = use === 'call' ? callSetupProblem(capabilities) : dictationSetupProblem(capabilities);
      if (ticket === latest.current) setProblem(found);
      return found === null;
    } catch {
      // The host could not answer: let the attempt go ahead and report its own error.
      if (ticket === latest.current) setProblem(null);
      return true;
    }
  }, []);

  const runAction = useCallback((action: VoiceSetupAction) => {
    setProblem(null);
    if (action === 'download-whisper') {
      // The download shows its progress in Settings → Voice; dictation uses it once installed.
      void window.agentApi.downloadOfflineVoiceModel('whisper-tiny').catch(() => { /* Settings shows the failure */ });
    }
    dispatchAppCommand({ type: 'open-settings', section: 'voice' });
  }, []);

  const dismiss = useCallback(() => {
    latest.current++;
    setProblem(null);
  }, []);

  return { problem, ensureReady, runAction, dismiss };
}

export type VoiceSetup = ReturnType<typeof useVoiceSetup>;
