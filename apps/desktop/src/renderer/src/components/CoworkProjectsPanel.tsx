/**
 * Sidebar panel for Cowork project workspaces (create / select).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
import { FolderKanban, Plus } from 'lucide-react';
import { Button, cn } from '@lablnet/ui';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';

interface CoworkProjectsPanelProps {
  projects: CoworkProject[];
  activeProjectId?: string;
  agentMode: string;
  onSelect: (id: string) => void;
  onCreate: () => void;
}

export function CoworkProjectsPanel({
  projects,
  activeProjectId,
  agentMode,
  onSelect,
  onCreate,
}: CoworkProjectsPanelProps) {
  if (agentMode !== 'cowork') return null;

  return (
    <div className="border-t border-white/[0.06] px-3 py-3">
      <div className="mb-2 flex items-center justify-between">
        <span
          className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground"
          title="Each project has its own chat history"
        >
          <FolderKanban className="h-3 w-3" />
          Cowork Projects
        </span>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onCreate} title="New project">
          <Plus className="h-3 w-3" />
        </Button>
      </div>
      <p className="mb-2 text-[10px] text-muted-foreground/80">Each project keeps a separate conversation.</p>
      {projects.length === 0 ? (
        <p className="text-xs text-muted-foreground">No projects yet</p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {projects.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onSelect(p.id)}
                className={cn(
                  'w-full rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                  activeProjectId === p.id
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:bg-white/[0.04] hover:text-foreground'
                )}
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}