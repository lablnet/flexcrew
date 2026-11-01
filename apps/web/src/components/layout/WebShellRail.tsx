import {
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Database,
  Folder,
  FolderKanban,
  GitBranch,
  LogOut,
  MessageSquare,
  Palette,
  PanelLeft,
  Search,
  Settings,
  Wallet,
} from 'lucide-react';
import { RailButton, ShellRailDivider, ShellRailFrame, usePersistedFlag } from '@flexcrew/ui';
import type { WebSurfaceId } from '../../lib/modes.js';

export interface WebShellRailProps {
  activeSurface: WebSurfaceId;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onNavigate: (path: string) => void;
  onOpenPalette: () => void;
  onSignOut: () => void;
}

/**
 * Always-visible left icon rail matching Desktop's ShellRail.
 * Labels expand on demand and persist in localStorage.
 */
export function WebShellRail({
  activeSurface,
  sidebarOpen,
  onToggleSidebar,
  onNavigate,
  onOpenPalette,
  onSignOut,
}: WebShellRailProps) {
  const [wide, setWide] = usePersistedFlag('flexcrew.rail.expanded', false);
  const rb = { expanded: wide } as const;

  return (
    <ShellRailFrame expanded={wide} topPaddingClass="pt-3">
      <RailButton {...rb} icon={PanelLeft} label={sidebarOpen ? 'Hide chats (⌘B)' : 'Show chats (⌘B)'} onClick={onToggleSidebar} />
      <ShellRailDivider expanded={wide} />
      <RailButton {...rb} icon={MessageSquare} label="Chats" active={activeSurface === 'chat'} onClick={() => onNavigate('/')} />
      <RailButton {...rb} icon={Palette} label="Design" active={activeSurface === 'design'} onClick={() => onNavigate('/design')} />
      <RailButton {...rb} icon={GitBranch} label="Diagram" active={activeSurface === 'diagram'} onClick={() => onNavigate('/diagram')} />
      <RailButton {...rb} icon={Database} label="DataHub" active={activeSurface === 'datahub'} onClick={() => onNavigate('/datahub')} />
      <RailButton {...rb} icon={Wallet} label="Finance" active={activeSurface === 'finance'} onClick={() => onNavigate('/finance')} />
      <ShellRailDivider expanded={wide} />
      <RailButton {...rb} icon={FolderKanban} label="Projects" active={activeSurface === 'projects'} onClick={() => onNavigate('/projects')} />
      <RailButton {...rb} icon={Folder} label="Workspaces" active={activeSurface === 'workspaces'} onClick={() => onNavigate('/workspaces')} />
      <RailButton {...rb} icon={Clock} label="Scheduled" active={activeSurface === 'schedules'} onClick={() => onNavigate('/schedules')} />
      <div className="min-h-0 flex-1" />
      <RailButton {...rb} icon={Search} label="Command palette (⌘K)" onClick={onOpenPalette} />
      <RailButton {...rb} icon={wide ? ChevronsLeft : ChevronsRight} label={wide ? 'Collapse' : 'Expand'} onClick={() => setWide(!wide)} />
      <RailButton {...rb} icon={Settings} label="Settings (⌘,)" active={activeSurface === 'settings'} onClick={() => onNavigate('/settings')} />
      <RailButton {...rb} icon={LogOut} label="Sign out" onClick={onSignOut} />
    </ShellRailFrame>
  );
}
