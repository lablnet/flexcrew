import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { IssueSummary } from '@flexcrew/core/services/git/pullRequests.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/** Long enough for the new chat's composer to mount before it is pre-filled. */
const PREFILL_DELAY_MS = 250;

interface IssuePickerOptions {
  open: boolean;
  newSession: (mode?: AgentMode, options?: { keepWorkspace?: boolean }) => Promise<unknown>;
  onClose: () => void;
}

/**
 * The issue picker: lists the repository's open issues, filters them, and starts a new Code chat
 * for the chosen one (in its own worktree when the folder allows) with the issue in the composer.
 * The message is never sent for the user.
 */
export function useIssuePicker({ open, newSession, onClose }: IssuePickerOptions) {
  const [issues, setIssues] = useState<IssueSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    let stale = false;
    setLoading(true);
    setError(null);
    setQuery('');
    void (async () => {
      try {
        const availability = await window.agentApi.issuesAvailability();
        if (stale) return;
        if (!availability.available) { setIssues([]); setError(availability.reason); return; }
        const list = await window.agentApi.listIssues();
        if (!stale) setIssues(list);
      } catch (failure) {
        if (!stale) { setIssues([]); setError(ipcErrorMessage(failure, 'The issues could not be loaded.')); }
      } finally {
        if (!stale) setLoading(false);
      }
    })();
    return () => { stale = true; };
  }, [open]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? issues.filter(issue => `#${issue.number} ${issue.title}`.toLowerCase().includes(needle)) : issues;
  }, [issues, query]);

  const choose = useCallback(async (issue: IssueSummary) => {
    setStarting(issue.number);
    setError(null);
    try {
      await newSession('build', { keepWorkspace: true });
      const { prompt } = await window.agentApi.startFromIssue(issue.number);
      onClose();
      window.setTimeout(() => dispatchAppCommand({ type: 'prefill-composer', text: prompt }), PREFILL_DELAY_MS);
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The issue could not be opened.'));
    } finally {
      setStarting(null);
    }
  }, [newSession, onClose]);

  return { issues: visible, total: issues.length, loading, starting, error, query, setQuery, choose };
}

export type IssuePickerController = ReturnType<typeof useIssuePicker>;
