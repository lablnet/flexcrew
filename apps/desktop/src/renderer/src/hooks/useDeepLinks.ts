import { useEffect, useRef } from 'react';
import { dispatchAppCommand } from '../lib/appCommands.js';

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
      if (!action.prompt) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => dispatchAppCommand({ type: 'prefill-composer', text: action.prompt }), PREFILL_DELAY_MS);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, []);
}
