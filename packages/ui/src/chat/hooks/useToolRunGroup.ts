import { useMemo, useState } from 'react';
import type { ToolOutputItem } from '@flexcrew/client/types/chat.js';
import { toolRunSummary } from '../lib/toolRuns.js';

/**
 * Open or closed state of one folded group of tool steps. It starts closed, opens by itself when a
 * step fails (until the user chooses), and shows the step running now while the turn works.
 */
export function useToolRunGroup(steps: ToolOutputItem[]) {
  const summary = useMemo(() => toolRunSummary(steps), [steps]);
  const [choice, setChoice] = useState<boolean | null>(null);
  const expanded = choice ?? summary.failed > 0;
  const current = summary.running ? [...steps].reverse().find(step => step.pending) : undefined;
  return {
    summary,
    expanded,
    current,
    toggle: () => setChoice(!expanded),
  };
}
