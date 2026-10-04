import { useCallback, useContext, useState } from 'react';
import type { SuggestedTask } from '@flexcrew/core/services/sessions/suggestedTask.js';
import { InSideChatContext, MainChatSessionContext } from '../contexts/InSideChatContext.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { useDesktopQueue } from '../lib/desktopQueue.js';
import { createSessionMemory } from '../lib/sessionMemory.js';
import { canHandOver, suggestedTaskHereAction } from '../lib/sideChat.js';

export type SuggestedTaskState = 'open' | 'here' | 'started' | 'dismissed';

const DONE: Record<Exclude<SuggestedTaskState, 'open' | 'here'>, string> = {
  started: 'Opened in a new chat. Press Send there to start it.',
  dismissed: 'Dismissed',
};
// What was chosen on a card, by chat, so a transcript that remounts does not offer it again.
const remembered = createSessionMemory<SuggestedTaskState>();

/**
 * Actions of a suggested-task card. Both do only what the user could do by hand: "Do it here"
 * sends the prompt through the main chat's queue (in Side Chat it is labelled "Send to main chat",
 * because that is where it goes); "New chat" opens a chat with the prompt in the
 * composer, where the user still presses Send. The choice is remembered while the app is open.
 * A prompt that is a slash command is never sent with one click (`canHandOver`).
 */
export function useSuggestedTask(task: SuggestedTask) {
  const queue = useDesktopQueue();
  const key = `${task.title}\n${task.prompt}`;
  const chat = useContext(MainChatSessionContext);
  const [state, setLocal] = useState<SuggestedTaskState>(() => remembered.get(chat, key) ?? 'open');
  const here = suggestedTaskHereAction(useContext(InSideChatContext));
  const set = useCallback((next: SuggestedTaskState) => { remembered.set(chat, key, next); setLocal(next); }, [chat, key]);

  const canDoHere = canHandOver(task.prompt);
  return {
    state,
    here,
    canDoHere,
    doneText: state === 'open' ? '' : state === 'here' ? here.done : DONE[state],
    doHere: useCallback(() => { if (canDoHere && queue.submit(task.prompt)) set('here'); }, [canDoHere, queue, task.prompt, set]),
    startNew: useCallback(() => { dispatchAppCommand({ type: 'start-task', prompt: task.prompt, worktree: task.worktree }); set('started'); }, [task.prompt, task.worktree, set]),
    dismiss: useCallback(() => set('dismissed'), [set]),
  };
}
