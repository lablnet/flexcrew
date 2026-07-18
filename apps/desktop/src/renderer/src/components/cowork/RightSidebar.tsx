import { useState } from 'react';
import { ChevronDown, FolderOpen, Clock, Plus, Folder } from 'lucide-react';
import { BrowserToggleButton } from '../workspace/sidebar/BrowserToggleButton.js';
import { frequencyLabel } from '@flexcrew/core/utils/scheduleFrequency.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';
import type { ContextFile } from '../../../../shared/types/workspace.js';
import type { TaskTodo } from '@flexcrew/core/types/taskTodo.js';
import { CoworkFolderList } from './CoworkFolderList.js';
import { SidebarShell } from '../workspace/sidebar/SidebarShell.js';
import { CollapsibleSection } from '../workspace/sidebar/CollapsibleSection.js';
import { ProgressSection } from '../workspace/sidebar/ProgressSection.js';
import { ContextFileList } from '../workspace/sidebar/ContextFileList.js';
import { folderName } from '../workspace/sidebar/sidebarUtils.js';
import {
  SidebarBrowserSection,
  BROWSER_SIDEBAR_SIZE,
  DEFAULT_SIDEBAR_SIZE,
} from '../workspace/sidebar/SidebarBrowserSection.js';
import { cn } from '@lablnet/ui';

import type { SidebarDockProps } from '../../lib/sidebarDock.js';

interface RightSidebarProps extends SidebarDockProps {
  activeProject?: CoworkProject;
  schedules: ScheduledTask[];
  todos: TaskTodo[];
  contextFiles: ContextFile[];
  coworkWorkspaceFolder: string | null;
  connectedDirs: string[];
  onOpenScheduleDialog: () => void;
  onOpenSchedulePage: () => void;
  onAddFolders: () => void;
  onRemoveFolder: (path: string) => void;
  onSetPrimaryFolder: (path: string) => void;
  sessionName?: string;
  browserOpen?: boolean;
  onToggleBrowser?: () => void;
  browserCovered?: boolean;
}

export function RightSidebar({
  activeProject,
  schedules,
  todos,
  contextFiles,
  coworkWorkspaceFolder,
  connectedDirs,
  onOpenScheduleDialog,
  onOpenSchedulePage,
  onAddFolders,
  onRemoveFolder,
  onSetPrimaryFolder,
  sessionName,
  browserOpen = false,
  onToggleBrowser,
  browserCovered = false,
  browserDocked = false,
  onDockBrowser,
  onCloseDockedBrowser,
  onDockPlan,
}: RightSidebarProps) {
  const [scheduleOpen, setScheduleOpen] = useState(true);
  const currentTitle = activeProject?.name || (coworkWorkspaceFolder ? folderName(coworkWorkspaceFolder) : 'Folders');

  const headerActions = onToggleBrowser ? (
    <BrowserToggleButton open={browserOpen || browserDocked} onToggle={browserDocked && onCloseDockedBrowser ? onCloseDockedBrowser : onToggleBrowser} />
  ) : undefined;

  return (
    <SidebarShell
      title={currentTitle}
      headerActions={headerActions}
      autoExpand={browserOpen}
      resizable={browserOpen ? BROWSER_SIDEBAR_SIZE : DEFAULT_SIDEBAR_SIZE}
    >
      {sessionName && (
        <SidebarBrowserSection
          sessionName={sessionName}
          browserOpen={browserOpen}
          browserCovered={browserCovered}
          onToggleBrowser={onToggleBrowser}
          onDockBrowser={onDockBrowser}
        />
      )}

      <CollapsibleSection
        title={
          <>
            {coworkWorkspaceFolder ? folderName(coworkWorkspaceFolder) : 'Folders'}
            {connectedDirs.length > 0 && (
              <span className="text-2xs text-muted-foreground shrink-0 ml-1">
                +{connectedDirs.length}
              </span>
            )}
          </>
        }
        icon={<FolderOpen className="h-4 w-4 text-muted-foreground shrink-0" />}
      >
        <CoworkFolderList
          primary={coworkWorkspaceFolder}
          connectedDirs={connectedDirs}
          onAddFolders={onAddFolders}
          onRemoveFolder={onRemoveFolder}
          onSetPrimaryFolder={onSetPrimaryFolder}
        />
      </CollapsibleSection>

      <ProgressSection todos={todos} onDock={onDockPlan} />

      <CollapsibleSection title="Context" flex>
        <ContextFileList
          files={contextFiles}
          emptyMessage="Add a folder above, then expand it to browse files."
          header={
            activeProject ? (
              <div className="flex items-center gap-2.5 rounded-lg p-2.5 bg-white/[0.03] text-white mb-2">
                <div className="flex h-7 w-7 items-center justify-center rounded bg-brand/15 text-brand-lighter shrink-0">
                  <Folder className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium m-0">{activeProject.name}</p>
                  <p className="text-2xs text-muted-foreground m-0 mt-0.5">Active project</p>
                </div>
              </div>
            ) : undefined
          }
        />
      </CollapsibleSection>

      <div className="p-4">
        <button
          type="button"
          onClick={() => setScheduleOpen(!scheduleOpen)}
          className="flex w-full items-center justify-between text-left font-medium text-[13px] text-subtle-light mb-2 bg-transparent border-0 cursor-pointer p-0"
        >
          <span>Scheduled ({schedules.length})</span>
          <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition', !scheduleOpen && '-rotate-90')} />
        </button>

        {scheduleOpen && (
          <div className="space-y-2">
            {schedules.length === 0 ? (
              <p className="text-micro text-muted-foreground m-0">No scheduled tasks yet.</p>
            ) : (
              schedules.slice(0, 4).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={onOpenSchedulePage}
                  className="flex w-full items-center gap-2 rounded-lg bg-white/[0.03] px-2.5 py-2 text-left border-0 cursor-pointer hover:bg-white/[0.06] transition"
                >
                  <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium truncate m-0 text-white">{s.name}</p>
                    <p className="text-2xs text-muted-foreground m-0">{frequencyLabel(s.frequency)}</p>
                  </div>
                </button>
              ))
            )}
            <button
              type="button"
              onClick={onOpenScheduleDialog}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border-0 bg-transparent hover:bg-white/[0.06] py-2 text-xs font-medium text-brand-lighter cursor-pointer transition"
            >
              <Plus className="h-3.5 w-3.5" />
              New schedule
            </button>
          </div>
        )}
      </div>
    </SidebarShell>
  );
}