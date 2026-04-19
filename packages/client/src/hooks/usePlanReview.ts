import { useState, useCallback } from 'react';
import { PlanState } from '../types/plan.js';
import { AppMode } from '../types/mode.js';

export type { AppMode } from '../types/mode.js';

export function usePlanReview(setMode: (mode: AppMode) => void) {
  const [planState, setPlanState] = useState<PlanState | null>(null);

  const setPlanMode = useCallback((
    text: string | null,
    onApprove?: () => void,
    onComment?: (comment: string) => void,
    onQuit?: () => void
  ) => {
    if (text === null) {
      setMode('chat');
      setPlanState(null);
    } else {
      setPlanState({
        text,
        onApprove: onApprove || (() => {}),
        onComment: onComment || (() => {}),
        onQuit: onQuit || (() => {})
      });
      setMode('plan');
    }
  }, [setMode]);

  return { planState, setPlanMode };
}