import { ArrowLeft } from 'lucide-react';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import { ProjectPickerPanel } from './ProjectPickerPanel.js';

interface ProjectsPageProps {
  projects: CoworkProject[];
  activeProjectId?: string;
  onBack: () => void;
  onSelect: (id: string) => void;
  onCreateScratch: (name: string, instructions: string) => void;
  onImportFromChat: () => void;
  onUseExistingFolder: () => void;
  onUpdate: (project: CoworkProject) => void;
  onDelete: (id: string) => void;
}

export function ProjectsPage({
  projects,
  activeProjectId,
  onBack,
  onSelect,
  onCreateScratch,
  onImportFromChat,
  onUseExistingFolder,
  onUpdate,
  onDelete,
}: ProjectsPageProps) {
  return (
    <div className="flex flex-1 flex-col min-h-0 bg-[#161619] text-white">
      <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-3 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:text-white hover:bg-white/[0.06] bg-transparent border-0 cursor-pointer transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <h2 className="text-sm font-semibold m-0">Projects</h2>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        <ProjectPickerPanel
          projects={projects}
          activeProjectId={activeProjectId}
          onSelect={(id) => { onSelect(id); onBack(); }}
          onCreateScratch={onCreateScratch}
          onImportFromChat={onImportFromChat}
          onUseExistingFolder={onUseExistingFolder}
          onUpdate={onUpdate}
          onDelete={onDelete}
        />
      </div>
    </div>
  );
}