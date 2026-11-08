import { useCallback, useEffect, useState } from 'react';
import type { AccountState } from '../../../shared/types/account.js';

/** The account of this computer: its state, kept current by the main process, and the three actions. */
export function useAccount() {
  const [state, setState] = useState<AccountState | null>(null);
  useEffect(() => {
    let live = true;
    void window.agentApi.accountState().then((s) => { if (live) setState(s); }).catch(() => undefined);
    const off = window.agentApi.onAccountChanged(setState);
    return () => { live = false; off(); };
  }, []);
  const act = useCallback(async (call: () => Promise<AccountState>) => { try { setState(await call()); } catch { /* the main process reports problems through the state */ } }, []);
  return {
    state,
    signIn: useCallback(() => act(() => window.agentApi.accountSignIn()), [act]),
    cancel: useCallback(() => act(() => window.agentApi.accountCancel()), [act]),
    signOut: useCallback(() => act(() => window.agentApi.accountSignOut()), [act]),
  };
}
