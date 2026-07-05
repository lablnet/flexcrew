import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BackgroundBrowserState } from '@flexcrew/core/types/backgroundBrowser.js';
import { backgroundBrowserChip } from '../lib/backgroundBrowser.js';
import { dispatchAppCommand } from '../lib/appCommands.js';

/**
 * Whether the agent is using this chat's in-app browser out of view: the chip to show (null when
 * it is not) and the Show action, which opens the browser pane on that same page.
 */
export function useBackgroundBrowser(sessionName: string) {
  const [state, setState] = useState<BackgroundBrowserState | null>(null);

  useEffect(() => {
    let disposed = false;
    setState(null);
    void window.agentApi.backgroundBrowserState(sessionName).then(
      (next) => { if (!disposed) setState(next); },
      () => { if (!disposed) setState(null); }
    );
    const unsubscribe = window.agentApi.onBackgroundBrowserState((next) => {
      // Other chats can have pages too; only this chat's state belongs here.
      if (!disposed && next.sessionName === sessionName) setState(next);
    });
    return () => { disposed = true; unsubscribe(); };
  }, [sessionName]);

  const chip = useMemo(() => backgroundBrowserChip(state), [state]);
  const show = useCallback(() => dispatchAppCommand({ type: 'open-browser' }), []);

  return { chip, show };
}
