import { FolderOpen, Globe } from 'lucide-react';
import type { TaskTodo } from '@flexcrew/core/types/taskTodo.js';
import type { ContextFile } from '../../../../shared/types/workspace.js';
import { FolderFileTree } from '../workspace/FolderFileTree.js';
import { SidebarShell } from '../workspace/sidebar/SidebarShell.js';
import { CollapsibleSection } from '../workspace/sidebar/CollapsibleSection.js';
import { ProgressSection } from '../workspace/sidebar/ProgressSection.js';
import { BackgroundTasksSection } from '../workspace/sidebar/BackgroundTasksSection.js';
import { ContextFileList } from '../workspace/sidebar/ContextFileList.js';
import { folderName } from '../workspace/sidebar/sidebarUtils.js';
import { SidebarBrowserSection } from '../workspace/sidebar/SidebarBrowserSection.js';

interface BuildSidebarProps {
  codeWorkspaceFolder: string | null;
  contextFiles: ContextFile[];
  todos: TaskTodo[];
  onPickWorkspace: () => void;
  sessionName?: string;
  browserOpen?: boolean;
  onToggleBrowser?: () => void;
  browserCovered?: boolean;
}

export function BuildSidebar({
  codeWorkspaceFolder,
  contextFiles,
  todos,
  onPickWorkspace,
  sessionName,
  browserOpen = false,
  onToggleBrowser,
  browserCovered = false,
}: BuildSidebarProps) {
  const currentTitle = codeWorkspaceFolder ? folderName(codeWorkspaceFolder) : 'Workspace';

  const headerActions = (
    <button
      type="button"
      onClick={onToggleBrowser}
      title={browserOpen ? 'Hide browser' : 'Open browser'}
      aria-label={browserOpen ? 'Hide browser' : 'Open browser'}
      className={`p-1 rounded-md transition cursor-pointer border-0 ${browserOpen
        ? 'bg-brand/20 text-brand-light'
        : 'text-subtle hover:text-white hover:bg-white/[0.06] bg-transparent'
        }`}
    >
      <Globe className="h-4 w-4" />
    </button>
  );

  return (
    <SidebarShell title={currentTitle} headerActions={headerActions}>
      {sessionName && (
        <SidebarBrowserSection
          sessionName={sessionName}
          browserOpen={browserOpen}
          browserCovered={browserCovered}
          onToggleBrowser={onToggleBrowser}
        />
      )}

      <CollapsibleSection
        title={codeWorkspaceFolder ? folderName(codeWorkspaceFolder) : 'Workspace'}
        icon={<FolderOpen className="h-4 w-4 text-muted-foreground shrink-0" />}
      >
        {codeWorkspaceFolder ? (
          <div className="space-y-2">
            <FolderFileTree rootDir={codeWorkspaceFolder} compact />
            <button
              type="button"
              onClick={onPickWorkspace}
              className="w-full rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06] py-2 text-micro font-medium text-brand-lighter cursor-pointer transition border-solid"
            >
              Change workspace
            </button>
          </div>
        ) : (
          <div>
            <p className="text-micro text-muted-foreground m-0 mb-2">
              Choose a project folder to browse files and run the agent.
            </p>
            <button
              type="button"
              onClick={onPickWorkspace}
              className="w-full rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06] py-2 text-micro font-medium text-brand-lighter cursor-pointer transition border-solid"
            >
              Choose workspace
            </button>
          </div>
        )}
      </CollapsibleSection>

      <ProgressSection todos={todos} />

      <BackgroundTasksSection />

      <CollapsibleSection title="Session context" flex bordered={false}>
        <ContextFileList
          files={contextFiles}
          emptyMessage="Files the agent reads or edits in this session appear here."
        />
      </CollapsibleSection>
    </SidebarShell>
  );
}