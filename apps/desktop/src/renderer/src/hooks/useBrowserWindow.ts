import { useCallback, useEffect, useState } from 'react';
import { ipcErrorMessage } from '../lib/ipcError.js';

/**
 * Whether the chat's browser page is in a window of its own, and the two moves between the pane and
 * that window. The page itself is moved by the host (a native view cannot be drawn into another
 * window by React), which is why the browser has its own button instead of the dock's pop-out.
 */
export function useBrowserWindow(sessionName: string) {
  const [poppedOut, setPoppedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void window.agentApi.dataHubBrowserState(sessionName).then(state => { if (!cancelled) setPoppedOut(!!state?.poppedOut); }).catch(() => undefined);
    const off = window.agentApi.onDataHubBrowserState(state => { if (state.sessionName === sessionName) setPoppedOut(!!state.poppedOut); });
    return () => { cancelled = true; off(); };
  }, [sessionName]);

  const toggle = useCallback(async () => {
    setError(null);
    try {
      await window.agentApi.dataHubBrowserControl(sessionName, poppedOut ? 'dock' : 'popout');
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The browser window could not be moved.'));
    }
  }, [sessionName, poppedOut]);

  return { poppedOut, toggle, error };
}
