import { Folder, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ConfirmDialog, EmptyState, InlineError, PageHeader, Skeleton } from '@flexcrew/ui';
import { useWorkspaces } from '../hooks/useWorkspaces.js';
import type { Workspace } from '../lib/types.js';

/** Workspace list with create and delete. */
export function WorkspacesPage() {
  const navigate = useNavigate();
  const workspaces = useWorkspaces();
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<Workspace | null>(null);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader title="Workspaces" subtitle="Private folders of files your chats can read and change." icon={Folder} />
      <div className="mx-auto w-full max-w-2xl space-y-4 px-8 pb-10">
        <form onSubmit={async (event) => { event.preventDefault(); const value = name.trim(); if (!value) return; setName(''); const created = await workspaces.create(value); if (created) navigate(`/workspaces/${created.id}`); }} className="flex gap-2">
          <input aria-label="Workspace name" value={name} onChange={(event) => setName(event.target.value)} placeholder="New workspace name" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
          <button type="submit" disabled={!name.trim()} className="cursor-pointer rounded-lg border-0 bg-brand px-3 py-2 text-sm font-medium text-brand-on hover:bg-brand-hover disabled:opacity-50">Create</button>
        </form>
        {workspaces.error && <InlineError message={workspaces.error} />}
        {workspaces.loading ? <Skeleton /> : workspaces.workspaces.length === 0 ? (
          <EmptyState icon={Folder} title="No workspaces yet" hint="Create one, then attach it to a chat." />
        ) : (
          <ul className="m-0 list-none space-y-2 p-0">
            {workspaces.workspaces.map((workspace) => (
              <li key={workspace.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-surface-card px-4 py-3">
                <Link to={`/workspaces/${workspace.id}`} className="flex min-w-0 items-center gap-2 text-sm text-white no-underline hover:underline"><Folder className="h-4 w-4 shrink-0 text-subtle" /> <span className="truncate">{workspace.name}</span></Link>
                <button type="button" aria-label={`Delete ${workspace.name}`} onClick={() => setDeleting(workspace)} className="cursor-pointer rounded-md border-0 bg-transparent p-1.5 text-subtle hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDialog open={deleting !== null} title="Delete workspace?" description={<>“{deleting?.name}” and every file in it will be permanently deleted.</>} confirmLabel="Delete" destructive
        onConfirm={() => { const target = deleting; setDeleting(null); if (target) void workspaces.remove(target.id); }} onCancel={() => setDeleting(null)} />
    </div>
  );
}
