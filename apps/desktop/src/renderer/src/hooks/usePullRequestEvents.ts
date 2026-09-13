import { useEffect, useRef, useState } from 'react';

/**
 * Auto-fix messages from the host. A fix request goes into the chat's normal queue exactly like
 * a typed message, and only when it is for the chat that is open; a "stopped" note is shown.
 */
export function usePullRequestEvents(sessionName: string | undefined, send: (text: string) => void): { note: string | null; dismiss: () => void } {
  const latest = useRef({ sessionName, send });
  latest.current = { sessionName, send };
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => window.agentApi.onPullRequestEvent(event => {
    if (event.sessionName !== latest.current.sessionName) return;
    if (event.kind === 'fix') latest.current.send(event.text);
    else setNote(event.text);
  }), []);
  useEffect(() => setNote(null), [sessionName]);

  return { note, dismiss: () => setNote(null) };
}
