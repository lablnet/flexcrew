import { useCallback, useState } from 'react';
import { diffCommand, parseGitStatus, revertCommand, type GitChange } from '../lib/gitStatus.js';
import { errorMessage } from './useAsync.js';
import type { WorkspaceFilesApi } from './useWorkspaceFiles.js';

/** Git changes of a workspace, read and reverted through the sandbox (`git` runs next to the files). */
export function useGitChanges(files: Pick<WorkspaceFilesApi, 'run'>) {
  const [changes, setChanges] = useState<GitChange[] | null>(null);
  const [notRepo, setNotRepo] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [diff, setDiff] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const status = await files.run('git status --porcelain');
      if (!status) return;
      if (status.exitCode !== 0) { setNotRepo(true); setChanges([]); return; }
      setNotRepo(false);
      setChanges(parseGitStatus(status.stdout));
      setSelected(null);
      setDiff('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [files]);

  const select = useCallback(async (change: GitChange) => {
    setSelected(change.path);
    setError(null);
    try {
      const result = await files.run(diffCommand(change));
      setDiff(result?.stdout.trim() ?? '');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [files]);

  /** Puts one file back as it was at the last commit. The caller confirms with the user first. */
  const revert = useCallback(async (change: GitChange) => {
    setBusy(true);
    setError(null);
    try {
      const result = await files.run(revertCommand(change));
      if (result && result.exitCode !== 0) setError(result.stderr.trim() || 'Could not revert the file');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
    await refresh();
  }, [files, refresh]);

  return { changes, notRepo, selected, diff, busy, error, refresh, select, revert };
}
