import { useCallback, useContext, useState } from 'react';
import type { SuggestedTask } from '@flexcrew/core/services/sessions/suggestedTask.js';
import type { NestedSessionCardData } from '@flexcrew/core/services/sessions/nestedSession.js';
import { InSideChatContext, MainChatSessionContext } from '../contexts/InSideChatContext.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { useDesktopQueue } from '../lib/desktopQueue.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { createSessionMemory } from '../lib/sessionMemory.js';
import { canHandOver, suggestedTaskHereAction } from '../lib/sideChat.js';

export type SuggestedTaskState = 'open' | 'starting' | 'here' | 'nested' | 'started' | 'dismissed';

const DONE: Record<'started' | 'dismissed' | 'nested', string> = {
  nested: 'Started in a chat of its own, under this one.',
  started: 'Opened in a new chat. Press Send there to start it.',
  dismissed: 'Dismissed',
};
// What was chosen on a card, by chat, so a transcript that remounts does not offer it again.
const remembered = createSessionMemory<SuggestedTaskState>();
// The nested chat a card started, so the card keeps showing it.
const startedChats = createSessionMemory<NestedSessionCardData>();

/**
 * Actions of a suggested-task card. "Start in a new chat" starts the task as a nested chat with
 * one click: it works in the background under this chat and the user stays here. The host applies
 * the same rules as the assistant's own `start_session`; where this chat cannot have nested chats
 * (a nested chat itself, a chat on another machine, too many running) it opens an ordinary new
 * chat with the prompt in the composer instead, which the user still sends. "Do it here" sends the
 * prompt through the main chat's queue (in Side Chat it is labelled "Send to main chat"). The
 * choice is remembered while the app is open. A prompt that is a slash command is never sent with
 * one click (`canHandOver`), so for such a prompt neither button that sends is offered.
 */
export function useSuggestedTask(task: SuggestedTask) {
  const queue = useDesktopQueue();
  const key = `${task.title}\n${task.prompt}`;
  const chat = useContext(MainChatSessionContext);
  const [state, setLocal] = useState<SuggestedTaskState>(() => remembered.get(chat, key) ?? 'open');
  const [nested, setNested] = useState<NestedSessionCardData | undefined>(() => startedChats.get(chat, key));
  const [error, setError] = useState<string | null>(null);
  const here = suggestedTaskHereAction(useContext(InSideChatContext));
  const set = useCallback((next: SuggestedTaskState) => {
    // "starting" is a moment, not a choice: a card that remounts meanwhile is open again.
    if (next !== 'starting') remembered.set(chat, key, next);
    setLocal(next);
  }, [chat, key]);

  const canDoHere = canHandOver(task.prompt);
  const openPrefilled = useCallback(() => {
    dispatchAppCommand({ type: 'start-task', prompt: task.prompt, worktree: task.worktree });
    set('started');
  }, [task.prompt, task.worktree, set]);

  const startNew = useCallback(async () => {
    setError(null);
    // No chat to nest under (a chat in its own window), or a prompt that must not be sent with one click.
    if (!chat || !canDoHere) { openPrefilled(); return; }
    set('starting');
    try {
      const result = await window.agentApi.startNestedSession(chat, { title: task.title, prompt: task.prompt, worktree: task.worktree });
      if (result.status === 'unavailable') { openPrefilled(); return; }
      if (result.status === 'failed') { setError(result.reason); set('open'); return; }
      const started = { sessionName: result.sessionName, title: result.title };
      startedChats.set(chat, key, started);
      setNested(started);
      set('nested');
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The task could not be started. Try again.'));
      set('open');
    }
  }, [chat, canDoHere, key, task.title, task.prompt, task.worktree, openPrefilled, set]);

  return {
    state,
    /** The user has not chosen yet (the buttons show). */
    choosing: state === 'open' || state === 'starting',
    /** A start is on its way: the buttons wait. */
    starting: state === 'starting',
    here,
    canDoHere,
    error,
    /** The nested chat this card started, to show in place of the buttons. */
    nested: state === 'nested' ? nested : undefined,
    doneText: state === 'open' || state === 'starting' ? '' : state === 'here' ? here.done : DONE[state],
    doHere: useCallback(() => { if (canDoHere && queue.submit(task.prompt)) set('here'); }, [canDoHere, queue, task.prompt, set]),
    startNew: useCallback(() => { void startNew(); }, [startNew]),
    dismiss: useCallback(() => set('dismissed'), [set]),
  };
}
