import { useMemo, useState } from 'react';
import {
  Search, Plus, Folder, Import, Sparkles, Pin, PinOff, Pencil, Trash2,
  ArrowUpDown, MoreHorizontal,
} from 'lucide-react';
import {
  Button, cn, Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter,
} from '@lablnet/ui';
import { sortCoworkProjects } from '@agentbuild/core/utils/coworkProjects.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { ProjectSort } from '../../../shared/types/workspace.js';

interface ProjectPickerPanelProps {
  projects: CoworkProject[];
  activeProjectId?: string;
  onSelect: (id: string) => void;
  onCreateScratch: (name: string, instructions: string) => void;
  onImportFromChat: () => void;
  onUseExistingFolder: () => void;
  onUpdate: (project: CoworkProject) => void;
  onDelete: (id: string) => void;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function ProjectPickerPanel({
  projects,
  activeProjectId,
  onSelect,
  onCreateScratch,
  onImportFromChat,
  onUseExistingFolder,
  onUpdate,
  onDelete,
}: ProjectPickerPanelProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<ProjectSort>('updated');
  const [showScratch, setShowScratch] = useState(false);
  const [scratchName, setScratchName] = useState('');
  const [scratchInstructions, setScratchInstructions] = useState('');
  const [editProject, setEditProject] = useState<CoworkProject | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = sortCoworkProjects(projects, sortBy);
    if (!q) return sorted;
    return sorted.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description?.toLowerCase().includes(q)
    );
  }, [projects, search, sortBy]);

  const handleScratchCreate = () => {
    if (!scratchName.trim()) return;
    onCreateScratch(scratchName.trim(), scratchInstructions.trim());
    setShowScratch(false);
    setScratchName('');
    setScratchInstructions('');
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
    <div className="flex flex-col h-full min-h-0 text-white">
      <div className="p-4 border-b border-white/[0.06]">
        <h3 className="text-sm font-semibold m-0">{projects.length} project{projects.length !== 1 ? 's' : ''}</h3>
        <p className="text-[11px] text-muted-foreground mt-1 m-0">Choose or create a Cowork project</p>
      </div>

      <div className="p-3 space-y-2 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => setShowScratch(true)}
          className="flex w-full items-center gap-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] p-3 text-left cursor-pointer transition"
        >
          <Sparkles className="h-4 w-4 text-[#a5b4fc] shrink-0" />
          <div>
            <p className="text-xs font-medium m-0">Start from scratch</p>
            <p className="text-[10px] text-muted-foreground m-0 mt-0.5">New folder with instructions and files</p>
          </div>
        </button>
        <button
          type="button"
          onClick={onImportFromChat}
          className="flex w-full items-center gap-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] p-3 text-left cursor-pointer transition"
        >
          <Import className="h-4 w-4 text-emerald-400 shrink-0" />
          <div>
            <p className="text-xs font-medium m-0">Import project</p>
            <p className="text-[10px] text-muted-foreground m-0 mt-0.5">Bring a project from Chat to Cowork</p>
          </div>
        </button>
        <button
          type="button"
          onClick={onUseExistingFolder}
          className="flex w-full items-center gap-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] p-3 text-left cursor-pointer transition"
        >
          <Folder className="h-4 w-4 text-amber-400 shrink-0" />
          <div>
            <p className="text-xs font-medium m-0">Use existing folder</p>
            <p className="text-[10px] text-muted-foreground m-0 mt-0.5">Point Cowork at a folder on disk</p>
          </div>
        </button>
      </div>

      <div className="px-3 py-2 flex items-center gap-2 border-b border-white/[0.06]">
        <div className="flex flex-1 items-center gap-2 rounded-lg bg-white/[0.04] border border-white/[0.06] px-2.5 py-1.5">
          <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects"
            className="bg-transparent border-0 text-xs text-white w-full focus:outline-none placeholder:text-muted-foreground/60"
          />
        </div>
        <button
          type="button"
          title="Sort"
          onClick={() => {
            const order: ProjectSort[] = ['updated', 'name', 'created'];
            const idx = order.indexOf(sortBy);
            setSortBy(order[(idx + 1) % order.length]!);
          }}
          className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white bg-transparent border-0 cursor-pointer"
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 p-2 space-y-1">
        {filtered.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-6">No projects found</p>
        ) : (
          filtered.map((p) => (
            <div key={p.id} className="relative group">
              <button
                type="button"
                onClick={() => onSelect(p.id)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition border-0 cursor-pointer',
                  activeProjectId === p.id
                    ? 'bg-[#6366f1]/15 text-white'
                    : 'bg-transparent hover:bg-white/[0.04] text-[#d1d1d6]'
                )}
              >
                {p.pinned && <Pin className="h-3 w-3 text-amber-400 shrink-0" />}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium truncate m-0">{p.name}</p>
                  <p className="text-[10px] text-muted-foreground m-0 mt-0.5">
                    {formatDate(p.updatedAt || p.createdAt)}
                    {p.source ? ` · ${p.source}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setMenuId(menuId === p.id ? null : p.id); }}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-white/[0.08] bg-transparent border-0 cursor-pointer text-muted-foreground"
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
              </button>
              {menuId === p.id && (
                <div className="absolute right-2 top-10 z-20 bg-[#25252d] border border-white/[0.08] rounded-lg shadow-xl p-1 flex flex-col min-w-[120px]">
                  <button
                    type="button"
                    onClick={() => { onUpdate({ ...p, pinned: !p.pinned }); setMenuId(null); }}
                    className="flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-white/[0.06] rounded bg-transparent border-0 cursor-pointer text-left text-white"
                  >
                    {p.pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                    {p.pinned ? 'Unpin' : 'Pin to top'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEditProject(p); setMenuId(null); }}
                    className="flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-white/[0.06] rounded bg-transparent border-0 cursor-pointer text-left text-white"
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => { setDeleteId(p.id); setMenuId(null); }}
                    className="flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-red-500/10 rounded bg-transparent border-0 cursor-pointer text-left text-red-400"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <Dialog open={showScratch} onOpenChange={setShowScratch}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Start from scratch</DialogTitle>
            <DialogDescription>Set up a new project with instructions.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <input
              value={scratchName}
              onChange={(e) => setScratchName(e.target.value)}
              placeholder="Project name"
              className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm"
            />
            <textarea
              value={scratchInstructions}
              onChange={(e) => setScratchInstructions(e.target.value)}
              placeholder="Instructions for the agent (optional)"
              rows={4}
              className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm resize-none"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowScratch(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleScratchCreate}>
              <Plus className="h-4 w-4 mr-1" /> Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editProject} onOpenChange={(o) => !o && setEditProject(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit project</DialogTitle>
          </DialogHeader>
          {editProject && (
            <div className="space-y-3">
              <input
                value={editProject.name}
                onChange={(e) => setEditProject({ ...editProject, name: e.target.value })}
                className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm"
              />
              <textarea
                value={editProject.description ?? ''}
                onChange={(e) => setEditProject({ ...editProject, description: e.target.value })}
                placeholder="Description"
                rows={2}
                className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm resize-none"
              />
              <textarea
                value={editProject.instructions ?? ''}
                onChange={(e) => setEditProject({ ...editProject, instructions: e.target.value })}
                placeholder="Instructions"
                rows={4}
                className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm resize-none"
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditProject(null)}>Cancel</Button>
            <Button variant="primary" onClick={handleEditSave}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete project?</DialogTitle>
            <DialogDescription>
              This removes the project and its instructions. Chat history for this project will remain on disk until you delete the session.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
            <Button variant="primary" className="bg-red-600 hover:bg-red-700" onClick={handleDeleteConfirm}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}