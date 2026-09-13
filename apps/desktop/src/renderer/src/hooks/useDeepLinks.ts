import { useEffect, useRef } from 'react';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/** Long enough for the new chat's composer to mount before it is pre-filled. */
const PREFILL_DELAY_MS = 250;

/**
 * Acts on `flexcrew://` links the host has validated. The host has already opened the new Code
 * chat; here the chat is only shown and the prompt placed in the composer (never sent).
 */
export function useDeepLinks(selectSession: (name: string) => void): void {
  const select = useRef(selectSession);
  select.current = selectSession;

  useEffect(() => {
    let timer: number | undefined;
    const unsubscribe = window.agentApi.onDeepLink(action => {
      if (action.kind === 'open-chat') {
        select.current(action.sessionName);
        return;
      }
      window.clearTimeout(timer);
      if (action.kind === 'start-issue') {
        // The host opened the chat in the confirmed folder; it gives the issue its own worktree.
        void window.agentApi.startFromIssue(action.number).then(({ prompt }) => {
          timer = window.setTimeout(() => dispatchAppCommand({ type: 'prefill-composer', text: prompt }), PREFILL_DELAY_MS);
        }).catch(failure => console.warn(ipcErrorMessage(failure, 'The issue could not be opened.')));
        return;
      }
      if (!action.prompt) return;
      const { prompt } = action;
      timer = window.setTimeout(() => dispatchAppCommand({ type: 'prefill-composer', text: prompt }), PREFILL_DELAY_MS);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, []);
}
