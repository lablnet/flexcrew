import { useEffect, useState } from 'react';
import type { NativeRuntimeStatus } from '@flexcrew/core/types/nativeRuntime.js';

export function useNativeRuntime(onBusy: (busy: boolean) => void) {
  const [status, setStatus] = useState<NativeRuntimeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try { const next = await window.agentApi.getNativeRuntime(); if (!disposed) setStatus(next); }
      catch (failure) { if (!disposed) setError(failure instanceof Error ? failure.message : 'Could not read native runtime status.'); }
      finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, []);
  const perform = async (action: () => Promise<NativeRuntimeStatus>) => {
    setBusy(true); onBusy(true); setError('');
    try { setStatus(await action()); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Native runtime operation failed.'); }
    finally { setBusy(false); onBusy(false); }
  };
  const percent = status?.total ? Math.min(100, Math.floor(status.downloaded / status.total * 100)) : undefined;
  const canStop = status?.state === 'running' || status?.state === 'error';
  return { status, canStop, busy: busy || !!status?.busy, error: error || status?.error, percent,
    install: () => perform(() => window.agentApi.installNativeRuntime()),
    installLocal: () => perform(() => window.agentApi.installLocalNativeRuntime()),
    start: () => perform(() => window.agentApi.startNativeRuntime()),
    stop: () => perform(() => window.agentApi.stopNativeRuntime()),
  };
}
