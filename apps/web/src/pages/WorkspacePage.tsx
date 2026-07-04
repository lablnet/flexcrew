import { FilePlus, Save } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState, InlineError, PageHeader, Skeleton } from '@flexcrew/ui';
import { FileTree } from '../components/workspaces/FileTree.js';
import { Terminal } from '../components/workspaces/Terminal.js';
import { useWorkspaceFiles } from '../hooks/useWorkspaceFiles.js';
import { formatBytes } from '../lib/files.js';

/** One workspace: file tree, text editor and sandbox terminal. */
export function WorkspacePage() {
  const { workspaceId = '' } = useParams();
  const files = useWorkspaceFiles(workspaceId);
  const [newPath, setNewPath] = useState('');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        variant="pane"
        title="Workspace"
        subtitle={files.listing ? `${files.listing.files.length} files · ${formatBytes(files.listing.usedBytes)} of ${formatBytes(files.listing.quotaBytes)}` : undefined}
        actions={<Link to="/workspaces" className="text-xs text-subtle no-underline hover:text-white">All workspaces</Link>}
      />
      {files.error && <div className="px-4 pt-2"><InlineError message={files.error} /></div>}
      <div className="flex min-h-0 flex-1">
        <div className="flex w-64 shrink-0 flex-col border-r border-white/[0.06]">
          <form onSubmit={(event) => { event.preventDefault(); const path = newPath.trim(); if (path) { setNewPath(''); void files.create(path); } }} className="flex items-center gap-1 p-2">
            <input aria-label="New file path" value={newPath} onChange={(event) => setNewPath(event.target.value)} placeholder="new/file.txt" className="min-w-0 flex-1 rounded-md border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand" />
            <button type="submit" aria-label="Create file" disabled={!newPath.trim()} className="cursor-pointer rounded-md border-0 bg-transparent p-1.5 text-subtle hover:text-white disabled:opacity-40"><FilePlus className="h-4 w-4" /></button>
          </form>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {files.loading && !files.listing ? <Skeleton /> : <FileTree nodes={files.tree} selected={files.selected} onSelect={(path) => void files.select(path)} onDelete={(path) => void files.remove(path)} />}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          {files.selected === null ? (
            <div className="flex min-h-0 flex-1 items-center justify-center"><EmptyState title="Select a file" hint="Pick a file on the left to view or edit it." /></div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-1.5">
                <span className="truncate font-mono text-xs text-subtle-light">{files.selected}{files.dirty ? ' •' : ''}</span>
                <button type="button" onClick={() => void files.save()} disabled={!files.dirty || files.saving} className="inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-brand px-2.5 py-1 text-xs font-medium text-brand-on disabled:cursor-not-allowed disabled:opacity-40">
                  <Save className="h-3.5 w-3.5" /> {files.saving ? 'Saving…' : 'Save'}
                </button>
              </div>
              <textarea aria-label="File contents" spellCheck={false} value={files.content} onChange={(event) => files.edit(event.target.value)}
                className="min-h-0 flex-1 resize-none border-0 bg-transparent p-3 font-mono text-xs leading-relaxed text-white outline-none" />
            </>
          )}
          <Terminal files={files} />
        </div>
      </div>
    </div>
  );
}
