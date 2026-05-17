import { useState } from 'react';
import { FolderOpen, Globe, X, ChevronDown, ChevronUp } from 'lucide-react';
import type { TaskTodo } from '@flexcrew/core/types/taskTodo.js';
import type { ContextFile } from '../../../../shared/types/workspace.js';
import { FolderFileTree } from '../workspace/FolderFileTree.js';
import { SidebarShell } from '../workspace/sidebar/SidebarShell.js';
import { CollapsibleSection } from '../workspace/sidebar/CollapsibleSection.js';
import { ProgressSection } from '../workspace/sidebar/ProgressSection.js';
import { BackgroundTasksSection } from '../workspace/sidebar/BackgroundTasksSection.js';
import { ContextFileList } from '../workspace/sidebar/ContextFileList.js';
import { folderName } from '../workspace/sidebar/sidebarUtils.js';
import { DataHubBrowserPane } from '../datahub/DataHubBrowserPane.js';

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
  const [browserCollapsed, setBrowserCollapsed] = useState(false);

  const headerActions = (
    <button
      type="button"
      onClick={onToggleBrowser}
      title={browserOpen ? 'Hide browser' : 'Open browser'}
      aria-label={browserOpen ? 'Hide browser' : 'Open browser'}
      className={`p-1 rounded-md transition cursor-pointer border-0 ${
        browserOpen
          ? 'bg-brand/20 text-brand-light'
          : 'text-subtle hover:text-white hover:bg-white/[0.06] bg-transparent'
      }`}
    >
      <Globe className="h-4 w-4" />
    </button>
  );

  return (
    <SidebarShell title={currentTitle} headerActions={headerActions}>
      {browserOpen && sessionName && (
        <div className="shrink-0 border-b border-white/[0.08] bg-surface-sidebar flex flex-col">
          <div className="flex items-center justify-between px-3 py-2 bg-white/[0.02] border-b border-white/[0.06]">
            <div className="flex items-center gap-2">
              <Globe className="h-3.5 w-3.5 text-brand-light" />
              <span className="text-xs font-medium text-white">Browser</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setBrowserCollapsed((v) => !v)}
                title={browserCollapsed ? 'Expand browser view' : 'Collapse browser view'}
                className="p-1 rounded text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent"
              >
                {browserCollapsed ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5" />
                )}
              </button>
              {onToggleBrowser && (
                <button
                  type="button"
                  onClick={onToggleBrowser}
                  title="Close browser"
                  className="p-1 rounded text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          <div
            className="w-full transition-all duration-150 overflow-hidden"
            style={{
              height: browserCollapsed ? 0 : 360,
              display: browserCollapsed ? 'none' : 'flex',
              flexDirection: 'column',
            }}
          >
            <DataHubBrowserPane
              sessionName={sessionName}
              covered={browserCovered || browserCollapsed}
              onCatalogChange={() => {}}
            />
          </div>
        </div>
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