import { useCallback, useRef } from 'react';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { dispatchAppCommand } from '../lib/appCommands.js';

/** Long enough for the new chat's composer to mount before it is pre-filled. */
export const PREFILL_DELAY_MS = 250;

interface StartTaskOptions {
  mode: AgentMode;
  newSession: (mode?: AgentMode, options?: { keepWorkspace?: boolean }) => Promise<unknown>;
}

/**
 * "Start in a new chat" of a suggested task: open a new chat of the same kind, give it its own
 * worktree when asked (Code chats, best effort) and put the prompt in the composer. The prompt is
 * never sent for the user.
 */
export function useStartTask({ mode, newSession }: StartTaskOptions) {
  const latest = useRef({ mode, newSession });
  latest.current = { mode, newSession };

  return useCallback(async (task: { prompt: string; worktree: boolean }) => {
    const { mode: current, newSession: create } = latest.current;
    await create(current, { keepWorkspace: true });
    if (task.worktree && current === 'build') {
      // Not a Git folder, or no folder yet: the chat simply starts without a worktree.
      await window.agentApi.enableWorktree().catch(() => undefined);
    }
    window.setTimeout(() => dispatchAppCommand({ type: 'prefill-composer', text: task.prompt }), PREFILL_DELAY_MS);
  }, []);
}
