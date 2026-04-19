import { Plus, MessageSquare, FolderOpen, Sparkles } from 'lucide-react';
import type { SessionMeta } from '@agentbuild/core/types/session.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import { projectIdFromCoworkSession } from '@agentbuild/core/types/cowork.js';
import {
  Sidebar,
  SidebarGroup,
  Button,
  cn,
} from '@lablnet/ui';
import { CoworkProjectsPanel } from './CoworkProjectsPanel.js';
import { DeliverablesTray } from './DeliverablesTray.js';
import type { DeliverableFile } from '../../../shared/types.js';

interface SessionSidebarProps {
  sessions: SessionMeta[];
  activeSession: string;
  projectRoot: string;
  agentMode: string;
  coworkProjects: CoworkProject[];
  coworkProjectId?: string;
  deliverables: DeliverableFile[];
  onSelect: (name: string) => void;
  onNew: () => void;
  onPickProject: () => void;
  onSelectCoworkProject: (id: string) => void;
  onCreateCoworkProject: () => void;
}

function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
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
  onSelect,
  onNew,
  onPickProject,
  onSelectCoworkProject,
  onCreateCoworkProject,
}: SessionSidebarProps) {
  const projectName = projectRoot.split('/').filter(Boolean).pop() || projectRoot;

  return (
    <Sidebar
      className="h-full shrink-0"
      logo={(
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary shadow-md shadow-primary/20">
            <Sparkles className="h-4 w-4 text-primary-foreground" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-none">AgentBuild</p>
            <p className="mt-1 text-xs text-muted-foreground">Desktop</p>
          </div>
        </div>
      )}
      footer={(
        <button
          type="button"
          onClick={onPickProject}
          className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left transition hover:bg-accent"
        >
          <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium">{projectName}</p>
            <p className="truncate text-[10px] text-muted-foreground">{projectRoot}</p>
          </div>
        </button>
      )}
    >
      <Button
        variant="primary"
        className="mb-4 w-full"
        leftIcon={<Plus className="h-4 w-4" />}
        onClick={onNew}
      >
        New chat
      </Button>

      <CoworkProjectsPanel
        projects={coworkProjects}
        activeProjectId={coworkProjectId}
        agentMode={agentMode}
        onSelect={onSelectCoworkProject}
        onCreate={onCreateCoworkProject}
      />

      <SidebarGroup title="Sessions">
        {sessions.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-muted-foreground">No saved sessions yet</p>
        ) : (
          sessions.map((session) => {
            const active = session.name === activeSession;
            return (
              <li key={session.name} className="list-none">
                <button
                  type="button"
                  onClick={() => onSelect(session.name)}
                  className={cn(
                    'flex w-full flex-col rounded-md px-3 py-2.5 text-left transition',
                    active
                      ? 'bg-primary text-primary-foreground shadow-md shadow-primary/10'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                >
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate text-sm font-medium">
                      {sessionTitle(session.name, coworkProjects)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 pl-5.5 text-[11px] opacity-80">
                    <span>{session.messageCount} msg{session.messageCount !== 1 ? 's' : ''}</span>
                    <span>·</span>
                    <span>{formatRelativeTime(session.updatedAt)}</span>
                  </div>
                </button>
              </li>
            );
          })
        )}
      </SidebarGroup>

      <DeliverablesTray files={deliverables} agentMode={agentMode} />
    </Sidebar>
  );
}