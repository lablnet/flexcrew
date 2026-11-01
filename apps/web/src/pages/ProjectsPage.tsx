import { useState, type FormEvent } from 'react';
import { FolderKanban, Plus, Trash2 } from 'lucide-react';
import { EmptyState, InlineError, PageHeader, Skeleton } from '@flexcrew/ui';
import { useApi } from '../hooks/useApi.js';
import { errorMessage, useLoader } from '../hooks/useAsync.js';

/** Cowork Projects CRUD page (`/projects`) backed by Postgres `/api/projects`. */
export function ProjectsPage() {
  const api = useApi();
  const { data, loading, error, setData } = useLoader(() => api.listProjects(), [api]);
  const projects = data ?? [];
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setActionError(null);
    try {
      const created = await api.createProject({ name: name.trim(), description: description.trim(), instructions: instructions.trim() });
      setData([created, ...projects]);
      setName('');
      setDescription('');
      setInstructions('');
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const remove = async (id: string) => {
    setActionError(null);
    try {
      await api.deleteProject(id);
      setData(projects.filter((p) => p.id !== id));
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        variant="pane"
        icon={FolderKanban}
        title="Projects"
        subtitle="Organize Cowork initiatives with reusable project instructions and context"
      />
      <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
        {(actionError ?? error) && <InlineError message={(actionError ?? error)!} />}

        <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h2 className="m-0 text-sm font-semibold text-white">New Cowork project</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Project name (e.g. Q3 Product Launch)"
              className="rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description"
              className="rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
          </div>
          <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={3} placeholder="Project-level instructions, tone, or deliverable rules…"
            className="w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand" />
          <button type="submit" disabled={!name.trim()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-brand px-4 py-2 text-xs font-medium text-brand-on hover:bg-brand-hover disabled:opacity-40">
            <Plus className="h-3.5 w-3.5" /> Create project
          </button>
        </form>

        {loading ? <Skeleton /> : projects.length === 0 ? (
          <EmptyState icon={FolderKanban} title="No projects yet" hint="Create a Cowork project above to organize instructions and deliverables." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {projects.map((project) => (
              <div key={project.id} className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="m-0 text-sm font-semibold text-white">{project.name}</h3>
                    <button type="button" aria-label={`Delete ${project.name}`} onClick={() => void remove(project.id)}
                      className="cursor-pointer rounded-md border-0 bg-transparent p-1 text-subtle hover:bg-red-500/15 hover:text-red-300">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {project.description && <p className="m-0 mt-1 text-xs text-subtle">{project.description}</p>}
                  {project.instructions && (
                    <p className="m-0 mt-2 line-clamp-3 rounded-lg bg-surface-code p-2.5 text-2xs text-subtle-light">{project.instructions}</p>
                  )}
                </div>
                <span className="text-3xs text-subtle-dim">Updated {new Date(project.updatedAt).toLocaleDateString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
