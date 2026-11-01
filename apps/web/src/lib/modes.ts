import { Code2, Database, FolderKanban, GitBranch, MessageSquare, Palette, Sparkles, Wallet, type LucideIcon } from 'lucide-react';
import type { ModeOption } from '@flexcrew/ui';

export type WebAgentMode = 'chat' | 'code' | 'cowork';

export const WEB_AGENT_MODES: readonly ModeOption<WebAgentMode>[] = [
  { id: 'chat', label: 'Chat', hint: 'General Q&A, research, and writing', icon: MessageSquare },
  { id: 'code', label: 'Code', hint: 'Edit workspace files, diffs, and sandbox terminal', icon: Code2 },
  { id: 'cowork', label: 'Cowork', hint: 'Projects, documents, deliverables, and workflows', icon: Sparkles },
];

export type WebSurfaceId =
  | 'chat'
  | 'design'
  | 'diagram'
  | 'datahub'
  | 'finance'
  | 'projects'
  | 'workspaces'
  | 'schedules'
  | 'settings';

export interface WebSurfaceInfo {
  id: WebSurfaceId;
  label: string;
  path: string;
  icon: LucideIcon;
}

export const WEB_SURFACES: readonly WebSurfaceInfo[] = [
  { id: 'chat', label: 'Chats', path: '/', icon: MessageSquare },
  { id: 'design', label: 'Design', path: '/design', icon: Palette },
  { id: 'diagram', label: 'Diagram', path: '/diagram', icon: GitBranch },
  { id: 'datahub', label: 'DataHub', path: '/datahub', icon: Database },
  { id: 'finance', label: 'Finance', path: '/finance', icon: Wallet },
  { id: 'workspaces', label: 'Workspaces', path: '/workspaces', icon: FolderKanban },
];

export function surfaceFromPath(pathname: string): WebSurfaceId {
  if (pathname.startsWith('/design')) return 'design';
  if (pathname.startsWith('/diagram')) return 'diagram';
  if (pathname.startsWith('/datahub')) return 'datahub';
  if (pathname.startsWith('/finance')) return 'finance';
  if (pathname.startsWith('/projects')) return 'projects';
  if (pathname.startsWith('/workspaces')) return 'workspaces';
  if (pathname.startsWith('/schedules')) return 'schedules';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'chat';
}
