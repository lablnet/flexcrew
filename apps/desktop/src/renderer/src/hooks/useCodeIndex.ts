import { useEffect, useRef, useState } from 'react';
import type { CodeIndexAction, CodeIndexStatus } from '@flexcrew/core/services/codeIndex/types.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/**
 * The project index of a chat: its status, kept current by what the host pushes (no polling), and
 * the actions on it. Everything is bound to the chat it was made for: a result that arrives after
 * another chat was opened is dropped.
 */
export function useCodeIndex(sessionName: string | undefined, visible: boolean) {
  const [status, setStatus] = useState<CodeIndexStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const busyRef = useRef(false);
  useEffect(() => {
    const current = ++generation.current;
    busyRef.current = false;
    setStatus(null); setError(''); setBusy(false);
    if (!sessionName || !visible) return;
    const live = () => generation.current === current;
    const stop = window.agentApi.onCodeIndexStatus(update => { if (live() && update.sessionName === sessionName) setStatus(update.status); });
    window.agentApi.codeIndexWatch(sessionName)
      .then(next => { if (live()) { setStatus(next); setError(''); } })
      .catch(failure => { if (live()) setError(ipcErrorMessage(failure, 'Could not read the project index.')); });
    return () => { generation.current++; busyRef.current = false; stop(); void window.agentApi.codeIndexUnwatch().catch(() => undefined); };
  }, [sessionName, visible]);
  const act = async (action: CodeIndexAction) => {
    if (!sessionName || !visible || busyRef.current) return;
    const current = generation.current;
    busyRef.current = true;
    setBusy(true); setError('');
    try {
      const next = await window.agentApi.codeIndex(action, sessionName);
      if (generation.current === current) setStatus(next);
    } catch (failure) {
      if (generation.current === current) setError(ipcErrorMessage(failure, 'Could not update the project index.'));
    } finally {
      if (generation.current === current) { busyRef.current = false; setBusy(false); }
    }
  };
  return { status, busy, error, toggle: () => act(status?.projectEnabled ? 'disable' : 'enable'), rebuild: () => act('rebuild'), remove: () => act('delete') };
}
