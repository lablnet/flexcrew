import { useCallback, useContext, useState } from 'react';
import { useMessageQueueApi } from '@flexcrew/ui';
import type { SuggestedTask } from '@flexcrew/core/services/sessions/suggestedTask.js';
import { InSideChatContext } from '../contexts/InSideChatContext.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { suggestedTaskHereAction } from '../lib/sideChat.js';

export type SuggestedTaskState = 'open' | 'here' | 'started' | 'dismissed';
const remembered = new Map<string, SuggestedTaskState>();

/**
 * Actions of a suggested-task card. Both do only what the user could do by hand: "Do it here"
 * sends the prompt through the main chat's queue (in Side Chat it is labelled "Send to main chat",
 * because that is where it goes); "New chat" opens a chat with the prompt in the
 * composer, where the user still presses Send. The choice is remembered while the app is open.
 */
export function useSuggestedTask(task: SuggestedTask) {
  const queue = useMessageQueueApi();
  const key = `${task.title}\n${task.prompt}`;
  const [state, setLocal] = useState<SuggestedTaskState>(() => remembered.get(key) ?? 'open');
  const here = suggestedTaskHereAction(useContext(InSideChatContext));
  const set = useCallback((next: SuggestedTaskState) => { remembered.set(key, next); setLocal(next); }, [key]);

  return {
    state,
    here,
    doHere: useCallback(() => { if (queue.submit(task.prompt)) set('here'); }, [queue, task.prompt, set]),
    startNew: useCallback(() => { dispatchAppCommand({ type: 'start-task', prompt: task.prompt, worktree: task.worktree }); set('started'); }, [task.prompt, task.worktree, set]),
    dismiss: useCallback(() => set('dismissed'), [set]),
  };
}
