import { useEffect, useRef } from 'react';

/**
 * Messages FlexCrew writes itself after a turn (a finish check, a design check). Each goes into
 * the chat's normal queue exactly like a typed message, and only when it is for the chat that is
 * open; one for another chat is dropped, never sent somewhere else.
 */
export function useAutomaticMessages(sessionName: string | undefined, send: (text: string) => void): void {
  const latest = useRef({ sessionName, send });
  latest.current = { sessionName, send };

  useEffect(() => window.agentApi.onAutoMessage(event => {
    if (event.sessionName === latest.current.sessionName) latest.current.send(event.text);
  }), []);
}
