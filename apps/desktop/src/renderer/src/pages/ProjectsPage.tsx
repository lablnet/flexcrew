import { formatDate } from '@flexcrew/core/utils/dateTime.js';
import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Folder,
  MoreHorizontal,
  Pin,
  PinOff,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@lablnet/ui';
import { sortCoworkProjects } from '@flexcrew/core/utils/coworkProjects.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { ProjectSort } from '../../../shared/types/workspace.js';
import { CreateProjectDialog } from '../components/cowork/CreateProjectDialog.js';

interface ProjectsPageProps {
  projects: CoworkProject[];
  activeProjectId?: string;
  onSelect: (id: string) => void;
  onCreateScratch: (name: string, instructions: string) => void;
  onUseExistingFolder: () => void;
  onUpdate: (project: CoworkProject) => void;
  onDelete: (id: string) => void;
}

function sourceLabel(source?: CoworkProject['source']): string {
  if (source === 'scratch') return 'From scratch';
  if (source === 'import') return 'Imported';
  if (source === 'existing') return 'Existing folder';
  return 'Project';
}

export function ProjectsPage({
  projects,
  activeProjectId,
  onSelect,
  onCreateScratch,
  onUseExistingFolder,
  onUpdate,
  onDelete,
}: ProjectsPageProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<ProjectSort>('updated');
  const [createOpen, setCreateOpen] = useState(false);
  const [editProject, setEditProject] = useState<CoworkProject | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = sortCoworkProjects(projects, sortBy);
    if (!q) return sorted;
    return sorted.filter(
      (p) => p.name.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q)
    );
  }, [projects, search, sortBy]);

  const cycleSort = () => {
    const order: ProjectSort[] = ['updated', 'name', 'created'];
    const idx = order.indexOf(sortBy);
    setSortBy(order[(idx + 1) % order.length]!);
  };

  const handleEditSave = () => {
    if (!editProject) return;
    onUpdate(editProject);
    setEditProject(null);
  };

  const handleDeleteConfirm = () => {
    if (!deleteId) return;
    onDelete(deleteId);
    setDeleteId(null);
  };

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-surface-sidebar text-white">
      <header className="shrink-0 border-b border-white/[0.06] px-8 py-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold m-0 tracking-tight">Projects</h1>
            <p className="text-sm text-muted-foreground m-0 mt-1">
              {projects.length} project{projects.length !== 1 ? 's' : ''} · global Cowork projects
              (link optional folders)
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4 mr-1.5" />
            New project
          </Button>
        </div>

        <div className="mt-5 flex items-center gap-3">
          <div className="flex flex-1 max-w-sm items-center gap-2 rounded-xl bg-white/[0.04] border border-white/[0.06] px-3 py-2">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects…"
              className="bg-transparent border-0 text-sm text-white w-full focus:outline-none placeholder:text-muted-foreground/50"
            />
          </div>
          <button
            type="button"
            title={`Sort by ${sortBy}`}
            onClick={cycleSort}
            className="flex items-center gap-1.5 rounded-xl border border-white/[0.06] bg-white/[0.04] px-3 py-2 text-xs text-muted-foreground hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            {sortBy === 'updated' ? 'Recently updated' : sortBy === 'name' ? 'Name' : 'Created'}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto min-h-0 px-8 py-6">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.04] border border-white/[0.06] mb-4">
              <Folder className="h-6 w-6 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium m-0">
              {search.trim() ? 'No projects match your search' : 'No projects yet'}
            </p>
            <p className="text-xs text-muted-foreground m-0 mt-1 max-w-xs">
              {search.trim()
                ? 'Try a different search term.'
                : 'Create a project to give Cowork a dedicated workspace with instructions and context.'}
            </p>
            {!search.trim() && (
              <Button
                variant="primary"
                size="sm"
                className="mt-5"
                onClick={() => setCreateOpen(true)}
              >
                <Plus className="h-4 w-4 mr-1.5" />
                New project
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((p) => (
              <div
                key={p.id}
                className={cn(
                  'group relative rounded-2xl border p-4 transition cursor-pointer',
                  activeProjectId === p.id
                    ? 'border-brand/40 bg-brand/8'
                    : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04] hover:border-white/[0.1]'
                )}
                onClick={() => onSelect(p.id)}
                onKeyDown={(e) => e.key === 'Enter' && onSelect(p.id)}
                role="button"
                tabIndex={0}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/15 shrink-0">
                    <Folder className="h-5 w-5 text-brand-lighter" />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuId(menuId === p.id ? null : p.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-white/[0.08] bg-transparent border-0 cursor-pointer text-muted-foreground transition"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-3 min-w-0">
                  <div className="flex items-center gap-1.5">
                    {p.pinned && <Pin className="h-3 w-3 text-amber-400 shrink-0" />}
                    <h3 className="text-sm font-semibold truncate m-0">{p.name}</h3>
                  </div>
                  {p.description ? (
                    <p className="text-xs text-muted-foreground m-0 mt-1 line-clamp-2">
                      {p.description}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground/60 m-0 mt-1 italic">
                      No description
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between text-2xs text-muted-foreground">
                  <span>{sourceLabel(p.source)}</span>
                  <span>{formatDate(p.updatedAt || p.createdAt)}</span>
                </div>

                {activeProjectId === p.id && (
                  <span className="absolute top-3 right-3 text-3xs font-semibold uppercase tracking-wider text-brand-lighter bg-brand/20 px-1.5 py-0.5 rounded">
                    Active
                  </span>
                )}

                {menuId === p.id && (
                  <div
                    className="absolute right-3 top-12 z-20 bg-surface-menu border border-white/[0.08] rounded-xl shadow-2xl p-1 flex flex-col min-w-[140px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onUpdate({ ...p, pinned: !p.pinned });
                        setMenuId(null);
                      }}
                      className="flex items-center gap-2 px-3 py-2 text-xs hover:bg-white/[0.06] rounded-lg bg-transparent border-0 cursor-pointer text-left text-white"
                    >
                      {p.pinned ? (
                        <PinOff className="h-3.5 w-3.5" />
                      ) : (
                        <Pin className="h-3.5 w-3.5" />
                      )}
                      {p.pinned ? 'Unpin' : 'Pin to top'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditProject(p);
                        setMenuId(null);
                      }}
                      className="flex items-center gap-2 px-3 py-2 text-xs hover:bg-white/[0.06] rounded-lg bg-transparent border-0 cursor-pointer text-left text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteId(p.id);
                        setMenuId(null);
                      }}
                      className="flex items-center gap-2 px-3 py-2 text-xs hover:bg-red-500/10 rounded-lg bg-transparent border-0 cursor-pointer text-left text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <CreateProjectDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreateScratch={onCreateScratch}
        onUseExistingFolder={onUseExistingFolder}
      />

      <Dialog open={!!editProject} onOpenChange={(o) => !o && setEditProject(null)}>
        <DialogContent className="max-w-md bg-surface-panel border-white/[0.08] text-white">
          <DialogHeader>
            <DialogTitle>Edit project</DialogTitle>
          </DialogHeader>
          {editProject && (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Name</label>
                <input
                  value={editProject.name}
                  onChange={(e) => setEditProject({ ...editProject, name: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Description</label>
                <textarea
                  value={editProject.description ?? ''}
                  onChange={(e) => setEditProject({ ...editProject, description: e.target.value })}
                  placeholder="Short summary"
                  rows={2}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white resize-none focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Instructions</label>
                <textarea
                  value={editProject.instructions ?? ''}
                  onChange={(e) => setEditProject({ ...editProject, instructions: e.target.value })}
                  placeholder="Agent instructions"
                  rows={4}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white resize-none focus:outline-none"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditProject(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleEditSave}>
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <DialogContent className="max-w-sm bg-surface-panel border-white/[0.08] text-white">
          <DialogHeader>
            <DialogTitle>Delete project?</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              This removes the project and its instructions. Chat history for this project stays on
              disk until you delete the session.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              className="bg-red-600 hover:bg-red-700"
              onClick={handleDeleteConfirm}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
