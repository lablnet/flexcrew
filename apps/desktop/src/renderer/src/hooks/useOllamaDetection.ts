import { useEffect, useRef } from 'react';
import type { OllamaDetection } from '../../../shared/types/settings.js';

/** Refresh only the visible Ollama form; serialize probes and dispose timers on navigation. */
export function useOllamaDetection(active: boolean, endpoint: string, onResult: (result: OllamaDetection) => void) {
  const listener = useRef(onResult);
  listener.current = onResult;
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const result = await window.agentApi.detectOllama(endpoint || undefined);
        if (!cancelled) listener.current(result);
      } catch { /* Explicit Retry detection reports errors for incomplete/invalid addresses. */ }
      finally { if (!cancelled) timer = setTimeout(() => void check(), 5000); }
    };
    timer = setTimeout(() => void check(), 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [active, endpoint]);
}
