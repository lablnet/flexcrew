import { useEffect, useRef, useState } from 'react';
import type {
  ComparisonProgress,
  RunComparisonResult,
  RunComparisonInput,
} from '@flexcrew/core/types/datahubComparison.js';
/** Own one cancellable comparison request and ignore stale progress/results after selection changes or unmount. */
export function useRunComparison(input: RunComparisonInput) {
  const [result, setResult] = useState<RunComparisonResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<ComparisonProgress | null>(null);
  const current = useRef<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { datasetId, beforeRunId, afterRunId, keyField, kind, offset } = input;
  useEffect(() => {
    setResult(null);
    setError('');
    setProgress(null);
    if (!beforeRunId || !afterRunId || !keyField) {
      setLoading(false);
      return;
    }
    const id = crypto.randomUUID();
    current.current = id;
    let active = true;
    setLoading(true);
    const unsubscribe = window.agentApi.onDataHubComparisonProgress((event) => {
      if (active && event.requestId === id) setProgress(event);
    });
    void window.agentApi
      .compareDataHubRuns({ datasetId, beforeRunId, afterRunId, keyField, kind, offset }, id)
      .then((value) => {
        if (active) setResult(value);
      })
      .catch((error) => {
        if (active) setError(String(error));
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          current.current = null;
        }
      });
    return () => {
      active = false;
      unsubscribe();
      if (current.current === id) {
        current.current = null;
        void window.agentApi.cancelDataHubComparison(id).catch(() => {});
      }
    };
  }, [datasetId, beforeRunId, afterRunId, keyField, kind, offset, attempt]);
  /** Cancellation reaches only this renderer's request; a later Retry starts a fresh attempt. */
  const cancel = () => {
    const id = current.current;
    if (id)
      void window.agentApi.cancelDataHubComparison(id).catch((error) => setError(String(error)));
  };
  return {
    result,
    error,
    loading,
    progress,
    cancel,
    retry: () => setAttempt((value) => value + 1),
  };
}
