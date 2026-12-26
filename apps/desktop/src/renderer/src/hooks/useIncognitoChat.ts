import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { incognitoView, type IncognitoInput, type IncognitoView } from '../lib/incognito.js';
import { forgetChatState } from '../lib/layout/chatStateCleanup.js';

export interface IncognitoChat extends IncognitoView {
  busy: boolean;
  /** Swap the empty open chat for an incognito one (same kind, same folder). */
  start(): void;
  /** Swap an empty incognito chat back for a normal one. */
  leave(): void;
}

type NewSession = (mode?: AgentMode, options?: { keepWorkspace?: boolean; incognito?: boolean }) => Promise<void>;

/**
 * The open chat's incognito state and the two swaps. Rules in `lib/incognito.ts`. When the window
 * moves off an incognito chat it forgets what it kept for it (dock layout, cards, clock), as for a
 * deleted chat; the host forgets the rest.
 */
export function useIncognitoChat(input: IncognitoInput & { sessionName: string | null }, newSession: NewSession): IncognitoChat {
  const [busy, setBusy] = useState(false);
  const view = incognitoView(input);
  const shown = useRef<{ name: string | null; incognito: boolean }>({ name: null, incognito: false });
  useEffect(() => {
    const previous = shown.current;
    if (previous.incognito && previous.name && previous.name !== input.sessionName) forgetChatState(previous.name);
    shown.current = { name: input.sessionName, incognito: input.incognito };
  }, [input.sessionName, input.incognito]);
  const swap = useCallback((incognito: boolean) => {
    setBusy(true);
    // A failure is shown by the agent hook's own error line, like any other new chat.
    void newSession(input.mode, { keepWorkspace: true, incognito }).finally(() => setBusy(false));
  }, [newSession, input.mode]);
  const start = useCallback(() => swap(true), [swap]);
  const leave = useCallback(() => swap(false), [swap]);
  return useMemo(() => ({ ...view, busy, start, leave }), [view.active, view.canStart, view.canLeave, busy, start, leave]);
}
