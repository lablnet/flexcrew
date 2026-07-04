import { useCallback, useState } from 'react';
import { buildFileTree, type TreeNode } from '../lib/files.js';
import type { ExecResult, FileListing } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

export interface WorkspaceFilesApi {
  listing: FileListing | null;
  tree: TreeNode[];
  loading: boolean;
  error: string | null;
  selected: string | null;
  content: string;
  dirty: boolean;
  saving: boolean;
  select: (path: string | null) => Promise<void>;
  edit: (value: string) => void;
  save: () => Promise<void>;
  create: (path: string) => Promise<void>;
  remove: (path: string) => Promise<void>;
  /** Terminal: runs a command in the sandbox and reloads the file list afterwards. */
  run: (command: string) => Promise<ExecResult | null>;
  running: boolean;
}

/** File browser, editor and terminal state for one workspace. */
export function useWorkspaceFiles(workspaceId: string): WorkspaceFilesApi {
  const api = useApi();
  const { data: listing, loading, error, reload } = useLoader(() => api.listFiles(workspaceId), [api, workspaceId]);
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const guard = useCallback(async (work: () => Promise<void>) => {
    setActionError(null);
    try { await work(); } catch (e) { setActionError(errorMessage(e)); }
  }, []);

  const select = useCallback(async (path: string | null) => {
    await guard(async () => {
      if (path === null) { setSelected(null); setContent(''); setSaved(''); return; }
      const file = await api.readFile(workspaceId, path);
      setSelected(path); setContent(file.content); setSaved(file.content);
    });
  }, [api, workspaceId, guard]);

  const save = useCallback(async () => {
    if (selected === null) return;
    setSaving(true);
    await guard(async () => { await api.writeFile(workspaceId, selected, content); setSaved(content); await reload(); });
    setSaving(false);
  }, [api, workspaceId, selected, content, guard, reload]);

  const create = useCallback(async (path: string) => {
    await guard(async () => { await api.writeFile(workspaceId, path, ''); await reload(); await select(path); });
  }, [api, workspaceId, guard, reload, select]);

  const remove = useCallback(async (path: string) => {
    await guard(async () => {
      await api.deleteFile(workspaceId, path);
      if (selected === path) await select(null);
      await reload();
    });
  }, [api, workspaceId, selected, guard, reload, select]);

  const run = useCallback(async (command: string): Promise<ExecResult | null> => {
    setRunning(true);
    let result: ExecResult | null = null;
    await guard(async () => {
      result = await api.exec(workspaceId, command);
      await reload();
      // A command may have changed the open file.
      if (selected && result.changed.includes(selected)) await select(selected);
    });
    setRunning(false);
    return result;
  }, [api, workspaceId, selected, guard, reload, select]);

  return {
    listing, tree: buildFileTree(listing?.files ?? []), loading, error: actionError ?? error, selected, content,
    dirty: selected !== null && content !== saved, saving, select, edit: setContent, save, create, remove, run, running,
  };
}
