import { useEffect, useRef, useState } from 'react';
import type { CodeIndexAction, CodeIndexStatus } from '@flexcrew/core/services/codeIndex/types.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/** Bind controls to their chat; late results from an old chat cannot replace the next one. */
export function useCodeIndex(sessionName: string | undefined, visible: boolean) {
  const [status, setStatus] = useState<CodeIndexStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const mutation = useRef(0);
  useEffect(() => {
    const current = ++generation.current;
    setStatus(null); setError(''); setBusy(false);
    if (!sessionName || !visible) return;
    const poll = async () => {
      const version = mutation.current;
      try {
        const next = await window.agentApi.codeIndex('status', sessionName);
        if (generation.current === current && mutation.current === version) { setStatus(next); setError(''); }
      } catch (error) {
        if (generation.current === current && mutation.current === version) setError(ipcErrorMessage(error, 'Could not read the project index.'));
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 1500);
    return () => { generation.current++; clearInterval(timer); };
  }, [sessionName, visible]);
  const act = async (action: CodeIndexAction) => {
    if (!sessionName || !visible) return;
    const current = generation.current;
    mutation.current++;
    setBusy(true); setError('');
    try {
      const next = await window.agentApi.codeIndex(action, sessionName);
      if (generation.current === current) setStatus(next);
    } catch (error) {
      if (generation.current === current) setError(ipcErrorMessage(error, 'Could not update the project index.'));
    } finally { if (generation.current === current) setBusy(false); }
  };
  return { status, busy, error, toggle: () => act(status?.projectEnabled ? 'disable' : 'enable'), rebuild: () => act('rebuild'), remove: () => act('delete') };
}
