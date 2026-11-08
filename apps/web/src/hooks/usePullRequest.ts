import { useCallback, useEffect, useState } from 'react';
import { normalizeRepo } from '../lib/pullRequest.js';
import type { PullRequestStatus } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';

const key = (id: string) => `flexcrew.pr.${id}`;

/** Which repository and branch a workspace's pull request lives on (remembered in this browser), and its status. */
export function usePullRequest(workspaceId: string) {
  const api = useApi();
  const [repo, setRepoState] = useState('');
  const [branch, setBranchState] = useState('');
  const [pull, setPull] = useState<PullRequestStatus | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try { const saved = JSON.parse(localStorage.getItem(key(workspaceId)) ?? 'null') as { repo?: string; branch?: string } | null; setRepoState(saved?.repo ?? ''); setBranchState(saved?.branch ?? ''); }
    catch { setRepoState(''); setBranchState(''); }
    setPull(undefined); setError(null);
  }, [workspaceId]);

  const check = useCallback(async () => {
    const normalized = normalizeRepo(repo);
    if (!normalized || !branch.trim()) { setError('Enter the repository (owner/repo) and the branch.'); return; }
    setBusy(true); setError(null);
    try {
      localStorage.setItem(key(workspaceId), JSON.stringify({ repo: normalized, branch: branch.trim() }));
      setRepoState(normalized);
      setPull(await api.githubPull(normalized, branch.trim()));
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }, [api, repo, branch, workspaceId]);

  return { repo, branch, setRepo: setRepoState, setBranch: setBranchState, pull, busy, error, check };
}
