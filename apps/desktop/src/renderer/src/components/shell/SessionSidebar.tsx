import { formatRelativeTime } from '@flexcrew/core/utils/dateTime.js';
import {
  Plus,
  MessageSquare,
  SlidersHorizontal,
  Code2,
  Folder,
  FileText,
  Clock,
  Inbox,
  Sliders,
  ArrowUpDown,
  ChevronDown,
  Download,
  PanelLeftClose,
  Database,
  GitBranch,
  Wallet,
  Settings,
} from 'lucide-react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import { projectIdFromCoworkSession } from '@flexcrew/core/types/cowork.js';
import { filterSessionsForTab } from '@flexcrew/core/utils/sessionNames.js';
import { useMemo } from 'react';
import { cn } from '@lablnet/ui';
import { useFileViewer } from '../../contexts/FileViewerContext.js';
import type { DeliverableFile } from '../../../../shared/types.js';
import type { MainView } from '../../../../shared/types/workspace.js';

interface SessionSidebarProps {
  sessions: SessionMeta[];
  activeSession: string;
  projectRoot: string;
  agentMode: string;
  coworkProjects: CoworkProject[];
  coworkProjectId?: string;
  deliverables: DeliverableFile[];
  onOpenArtifacts?: () => void;
  activeTab: 'chat' | 'cowork' | 'code' | 'design' | 'diagram' | 'datahub' | 'finance';
  onTabChange: (tab: 'chat' | 'cowork' | 'code') => void;
  onOpenDesign?: () => void;
  onOpenDiagram?: () => void;
  onOpenDatahub?: () => void;
  onOpenFinance?: () => void;
  onCollapse?: () => void;
  onOpenSettings?: () => void;
  onSelect: (name: string) => void;
  onNew: () => void;
  onNavigatePage: (view: 'projects' | 'schedule') => void;
  mainView: MainView;
  onSelectCoworkProject: (id: string) => void;
  onCreateCoworkProject: () => void;
  schedulesCount?: number;
}

function sessionTitle(name: string, coworkProjects: CoworkProject[]): string {
  const projectId = projectIdFromCoworkSession(name);
  if (projectId) {
    const project = coworkProjects.find((p) => p.id === projectId);
    if (project) return project.name;
  }
  return name.replace(/-/g, ' ').replace(/_/g, ' ');
}

export function SessionSidebar({
  sessions,
  activeSession,
  projectRoot,
  agentMode,
  coworkProjects,
  coworkProjectId,
  deliverables,
  onOpenArtifacts,
  activeTab,
  onTabChange,
  onSelect,
  onNew,
  onNavigatePage,
  mainView,
  onSelectCoworkProject,
  onCreateCoworkProject,
  onOpenDesign,
  onOpenDiagram,
  onOpenDatahub,
  onOpenFinance,
  onCollapse,
  onOpenSettings,
  schedulesCount = 0,
}: SessionSidebarProps) {
  const { openFile } = useFileViewer();
  const projectName = projectRoot.split('/').filter(Boolean).pop() || projectRoot;
  void agentMode;
  void coworkProjectId;
  void onSelectCoworkProject;
  void onCreateCoworkProject;
  void projectName;
  void coworkProjects;

  const visibleSessions = useMemo(
    () => filterSessionsForTab(activeTab, sessions),
    [activeTab, sessions]
  );

  return (
    <aside className="w-64 bg-surface-sidebar border-r border-white/[0.06] flex flex-col h-full overflow-hidden shrink-0 select-none text-subtle-light">
      {/* Top Header / Mac Titlebar Spacing & Window Actions */}
      <div className="flex items-center justify-between px-4 pt-3 pb-2">
        {/* Placeholder spacer for Mac traffic lights (actual buttons are handled by native frame) */}
        <div className="flex items-center gap-1.5 w-16 h-3">
          <div className="w-3 h-3 rounded-full bg-transparent" />
          <div className="w-3 h-3 rounded-full bg-transparent" />
          <div className="w-3 h-3 rounded-full bg-transparent" />
        </div>

        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            title="Hide sidebar"
            className="p-1 text-subtle hover:text-white transition bg-transparent border-0 cursor-pointer"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Tabs Switcher: Chat | Cowork | Code */}
      <div className="px-3 py-2">
        <div className="flex rounded-xl bg-white/[0.04] p-0.5 ring-1 ring-white/[0.06] w-full">
          <button
            type="button"
            onClick={() => onTabChange('chat')}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer border-0',
              activeTab === 'chat'
                ? 'bg-surface-hover text-white shadow-sm'
                : 'text-muted-foreground hover:text-white bg-transparent'
            )}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Chat</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('cowork')}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer border-0',
              activeTab === 'cowork'
                ? 'bg-surface-hover text-white shadow-sm'
                : 'text-muted-foreground hover:text-white bg-transparent'
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Cowork</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('code')}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer border-0',
              activeTab === 'code'
                ? 'bg-surface-hover text-white shadow-sm'
                : 'text-muted-foreground hover:text-white bg-transparent'
            )}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>Code</span>
          </button>
        </div>
      </div>

      {/* New Task / Chat Button */}
      <div className="px-3 py-2">
        <button
          onClick={onNew}
          className="flex w-full items-center justify-between rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] px-3.5 py-2.5 text-left text-sm font-medium text-white transition active:scale-[0.98] cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-white" />
            <span>New task</span>
          </div>
          <FileText className="h-4 w-4 text-muted-foreground opacity-60" />
        </button>
      </div>

      {/* Quick Navigation Panel */}
      <div className="px-3 py-1 space-y-0.5">
        <button
          type="button"
          onClick={() => onNavigatePage('projects')}
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium transition border-0 cursor-pointer',
            mainView === 'projects'
              ? 'bg-white/[0.08] text-white'
              : 'text-subtle-light hover:bg-white/[0.04] hover:text-white bg-transparent'
          )}
        >
          <Folder className="h-4 w-4 text-muted-foreground" />
          <span className="flex-1 truncate">Projects</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (deliverables.length > 0) {
              openFile(deliverables[deliverables.length - 1].path);
            }
            onOpenArtifacts?.();
          }}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-white/[0.04] hover:text-white transition text-subtle-light bg-transparent border-0 cursor-pointer"
        >
          <FileText className="h-4 w-4 text-muted-foreground" />
          <span className="flex-1">Artifacts</span>
          {deliverables.length > 0 && (
            <span className="bg-brand text-white text-2xs px-1.5 py-0.5 rounded-full font-bold">
              {deliverables.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigatePage('schedule')}
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium transition border-0 cursor-pointer',
            mainView === 'schedule'
              ? 'bg-white/[0.08] text-white'
              : 'text-subtle-light hover:bg-white/[0.04] hover:text-white bg-transparent'
          )}
        >
          <Clock className="h-4 w-4 text-muted-foreground" />
          <span className="flex-1">Scheduled</span>
          {schedulesCount > 0 && (
            <span className="bg-white/[0.08] text-muted-foreground text-2xs px-1.5 py-0.5 rounded-full font-bold">
              {schedulesCount}
            </span>
          )}
        </button>

        <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-white/[0.04] hover:text-white transition text-subtle-light bg-transparent border-0 cursor-pointer">
          <Inbox className="h-4 w-4 text-muted-foreground" />
          <span className="flex-1">Dispatch</span>
          <span className="bg-white/[0.08] text-muted-foreground text-3xs px-1 py-0.5 rounded">
            Beta
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-white/[0.04] hover:text-white transition text-subtle-light bg-transparent border-0 cursor-pointer"
        >
          <Sliders className="h-4 w-4 text-muted-foreground" />
          <span className="flex-1">Customize</span>
        </button>
      </div>

      {/* Recents Sessions */}
      <div className="flex-1 overflow-y-auto min-h-0 mt-4 px-3">
        <div className="flex items-center justify-between px-3 mb-2">
          <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground/60">
            Recents
          </span>
          <ArrowUpDown className="h-3 w-3 text-muted-foreground/40 cursor-pointer hover:text-white transition" />
        </div>

        <ul className="space-y-0.5 p-0 m-0">
          {visibleSessions.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground/50">
              No {activeTab} sessions yet
            </p>
          ) : (
            visibleSessions.map((session) => {
              const active = session.name === activeSession;
              return (
                <li key={session.name} className="list-none">
                  <button
                    type="button"
                    onClick={() => onSelect(session.name)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition cursor-pointer border-0',
                      active
                        ? 'bg-white/[0.06] text-white font-medium'
                        : 'text-muted-foreground hover:bg-white/[0.03] hover:text-white bg-transparent'
                    )}
                  >
                    {/* Bullet dot indicator */}
                    <div
                      className={cn(
                        'w-1.5 h-1.5 rounded-full shrink-0',
                        active ? 'bg-brand' : 'bg-transparent border border-muted-foreground/40'
                      )}
                    />
                    <span className="truncate text-xs flex-1">
                      {sessionTitle(session.name, coworkProjects)}
                    </span>
                    <span className="text-3xs text-muted-foreground/60 tabular-nums">
                      {formatRelativeTime(session.updatedAt)}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>

      {/* Bottom Profile and Settings Section */}
      <div className="border-t border-white/[0.06] p-3 space-y-2.5 bg-surface-sidebar">
        {/* Design Toggle Link */}
        <button
          type="button"
          onClick={onOpenDesign}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition border-0 cursor-pointer',
            mainView === 'design'
              ? 'bg-brand/15 text-brand-lighter'
              : 'hover:bg-white/[0.04] text-muted-foreground hover:text-white bg-transparent'
          )}
        >
          <div className="w-5 h-5 rounded-md bg-brand/10 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="h-3.5 w-3.5 text-brand-light" />
          </div>
          <span className="flex-1 font-medium">Design</span>
        </button>

        {/* Diagram Toggle Link */}
        <button
          type="button"
          onClick={onOpenDiagram}
          aria-current={mainView === 'diagram' ? 'page' : undefined}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition border-0 cursor-pointer',
            mainView === 'diagram'
              ? 'bg-indigo-500/15 text-indigo-300'
              : 'hover:bg-white/[0.04] text-muted-foreground hover:text-white bg-transparent',
          )}
        >
          <div className="w-5 h-5 rounded-md bg-indigo-500/10 flex items-center justify-center shrink-0">
            <GitBranch className="h-3.5 w-3.5 text-indigo-400" />
          </div>
          <span className="flex-1 font-medium">Diagram</span>
        </button>

        {/* DataHub Toggle Link */}
        <button
          type="button"
          onClick={onOpenDatahub}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition border-0 cursor-pointer',
            mainView === 'datahub'
              ? 'bg-indigo-500/15 text-indigo-300'
              : 'hover:bg-white/[0.04] text-muted-foreground hover:text-white bg-transparent'
          )}
        >
          <div className="w-5 h-5 rounded-md bg-indigo-500/10 flex items-center justify-center shrink-0">
            <Database className="h-3.5 w-3.5 text-indigo-400" />
          </div>
          <span className="flex-1 font-medium">DataHub</span>
        </button>

        <button
          type="button"
          onClick={onOpenFinance}
          aria-current={mainView === 'finance' ? 'page' : undefined}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition border-0 cursor-pointer',
            mainView === 'finance'
              ? 'bg-indigo-500/15 text-indigo-300'
              : 'hover:bg-white/[0.04] text-muted-foreground hover:text-white bg-transparent'
          )}
        >
          <div className="w-5 h-5 rounded-md bg-indigo-500/10 flex items-center justify-center shrink-0">
            <Wallet className="h-3.5 w-3.5 text-indigo-400" />
          </div>
          <span className="flex-1 font-medium">Finance</span>
        </button>

        {/* User profile row */}
        <div className="flex items-center justify-between gap-2.5">
          <details className="relative flex-1 min-w-0">
            <summary
              className="flex items-center gap-2.5 rounded-lg p-1.5 hover:bg-white/[0.04] text-left transition cursor-pointer list-none"
              aria-label="User menu"
            >
              <div className="h-7 w-7 rounded-full bg-indigo-900 text-white flex items-center justify-center font-bold text-xs shrink-0 ring-1 ring-white/10">
                MN
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <p className="truncate text-xs font-semibold text-white m-0">User</p>
                  {/* <span className="text-3xs bg-white/[0.08] text-muted-foreground px-1 py-0.25 rounded">Pro</span> */}
                </div>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            </summary>
            <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-white/10 bg-surface-elevated p-1 shadow-xl">
              <button
                type="button"
                onClick={(event) => {
                  event.currentTarget.closest('details')?.removeAttribute('open');
                  onOpenSettings?.();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-white hover:bg-white/5"
              >
                <Settings className="h-4 w-4" />
                Settings
              </button>
            </div>
          </details>

          {/* Status/Sync Icon with blue badge */}
          <div className="relative p-1.5 hover:bg-white/[0.04] rounded-lg cursor-pointer text-muted-foreground hover:text-white shrink-0">
            <Download className="h-4 w-4" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-500 border border-surface-sidebar" />
          </div>
        </div>
      </div>
    </aside>
  );
}
