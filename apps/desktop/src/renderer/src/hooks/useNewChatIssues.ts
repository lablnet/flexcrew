import { useCallback, useEffect, useState } from 'react';
import type { IssueSummary } from '@flexcrew/core/services/git/pullRequests.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/** How many issues the start screen shows; the dialog lists the rest. */
export const START_SCREEN_ISSUES = 4;

/**
 * Open issues of the repository for the empty Code chat's start screen. Quiet when the folder has
 * no supported host or no issues (nothing is shown, no error). Choosing one makes this chat work in
 * its own worktree and pre-fills the issue; it is never sent for the user.
 */
export function useNewChatIssues(enabled: boolean) {
  const [issues, setIssues] = useState<IssueSummary[]>([]);
  const [starting, setStarting] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) { setIssues([]); return; }
    let stale = false;
    void (async () => {
      try {
        const availability = await window.agentApi.issuesAvailability();
        if (stale || !availability.available) return;
        const list = await window.agentApi.listIssues();
        if (!stale) setIssues(list.slice(0, START_SCREEN_ISSUES));
      } catch {
        // No issues are offered; the Issue button still explains why.
      }
    })();
    return () => { stale = true; };
  }, [enabled]);

  const choose = useCallback(async (issue: IssueSummary) => {
    setStarting(issue.number);
    setError(null);
    try {
      const { prompt } = await window.agentApi.startFromIssue(issue.number);
      dispatchAppCommand({ type: 'prefill-composer', text: prompt });
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The issue could not be opened.'));
    } finally {
      setStarting(null);
    }
  }, []);

  return { issues, starting, error, choose };
}
