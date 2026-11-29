import { useMemo } from 'react';
import { type PaletteItem, type ThemePreference } from '@flexcrew/ui';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { settingsSections } from '../components/settings/SettingsPage.js';
import type { AgentTab } from '../lib/navigation.js';

interface PaletteSession { name: string; title: string; pinned?: boolean }

interface PaletteDeps {
  isCodeChat?: boolean;
  sessions: PaletteSession[];
  onSelectSession: (name: string) => void;
  onNewChat: () => void;
  onChangeTab: (tab: AgentTab) => void;
  onOpenDesign: () => void;
  onOpenDiagram: () => void;
  onOpenDatahub: () => void;
  onOpenFinance: () => void;
  onNavigatePage: (view: 'projects' | 'schedule') => void;
  onSetTheme: (preference: ThemePreference) => void;
  /** Whether the current mode allows interactive voice calls (hides the call action otherwise). */
  voiceCallSupported: boolean;
  /** Whether other chats may leave messages in the open chat; undefined where chats cannot (the entry is hidden). */
  sessionNotesBlocked?: boolean;
  /** The open chat has a worktree or project folder to show; the entry is hidden otherwise. */
  folderToReveal?: string;
}

/** Builds the palette's items from app navigation. Order here is the order shown for an empty query. */
export function usePaletteItems(d: PaletteDeps): PaletteItem[] {
  return useMemo(() => {
    const item = (group: string, id: string, title: string, run: () => void, extra: Partial<PaletteItem> = {}): PaletteItem => ({ id: `${group}:${id}`, title, group, run, ...extra });
    return [
      item('Actions', 'new', 'New chat', d.onNewChat, { keywords: ['create', 'start'] }),
      ...(d.voiceCallSupported
        ? [item('Actions', 'voice-call', 'Start interactive voice call', () => dispatchAppCommand({ type: 'start-voice-call' }), { keywords: ['voice', 'call', 'speak', 'live', 'screen', 'camera'] })]
        : []),
      item('Actions', 'timeline', 'Timeline: turns and fork…', () => dispatchAppCommand({ type: 'open-timeline' }), { keywords: ['history', 'fork', 'turns', 'diff', 'code'] }),
      item('Actions', 'dock-browser', 'Dock the browser beside the chat', () => dispatchAppCommand({ type: 'open-pane', pane: 'browser' }), { keywords: ['pane', 'web', 'page', 'code', 'cowork'] }),
      item('Actions', 'chat-beside', 'Show another chat beside this one', () => dispatchAppCommand({ type: 'show-chat-beside' }), { keywords: ['split', 'side by side', 'compare', 'watch', 'code', 'cowork'] }),
      item('Actions', 'dock-tasks', 'Dock the background tasks beside the chat', () => dispatchAppCommand({ type: 'open-pane', pane: 'tasks' }), { keywords: ['pane', 'processes', 'jobs', 'running', 'code'] }),
      item('Actions', 'dock-tests', 'Dock the test results beside the chat', () => dispatchAppCommand({ type: 'open-pane', pane: 'tests' }), { keywords: ['pane', 'test', 'run tests', 'failing', 'vitest', 'jest', 'pytest', 'code'] }),
      ...(d.isCodeChat ? [item('Actions', 'dock-project', 'Show project settings and code index', () => dispatchAppCommand({ type: 'open-pane', pane: 'project' }), { keywords: ['pane', 'indexing', 'rebuild', 'project', 'code'] })] : []),
      item('Actions', 'dock-terminal', 'Dock the terminal beside the chat', () => dispatchAppCommand({ type: 'open-pane', pane: 'terminal' }), { keywords: ['pane', 'shell', 'console', 'command', 'code', 'cowork'] }),
      item('Actions', 'dock-changes', 'Dock the changes beside the chat', () => dispatchAppCommand({ type: 'open-pane', pane: 'changes' }), { keywords: ['pane', 'diff', 'review', 'code', 'cowork'] }),
      item('Actions', 'dock-files', 'Dock the file viewer beside the chat', () => dispatchAppCommand({ type: 'open-pane', pane: 'files' }), { keywords: ['pane', 'editor', 'open', 'code', 'cowork'] }),
      item('Actions', 'dock-specialists', 'Show the specialists beside the chat', () => dispatchAppCommand({ type: 'open-pane', pane: 'subagent' }), { keywords: ['pane', 'subagent', 'agents', 'parallel', 'helpers', 'code', 'cowork'] }),
      item('Actions', 'dock-plan', 'Dock the plan beside the chat', () => dispatchAppCommand({ type: 'open-pane', pane: 'plan' }), { keywords: ['pane', 'todo', 'progress', 'steps', 'code', 'cowork'] }),
      ...(d.sessionNotesBlocked === undefined ? [] : [item('Actions', 'session-notes',
        d.sessionNotesBlocked ? 'Allow messages from other chats in this chat' : 'Stop other chats leaving messages in this chat',
        () => void window.agentApi.setSessionNotesBlocked(!d.sessionNotesBlocked), { keywords: ['notes', 'messages', 'cross', 'chats', 'code', 'cowork'] })]),
      ...(d.folderToReveal ? [item('Actions', 'reveal-folder', 'Show the chat\'s folder in the file manager', () => dispatchAppCommand({ type: 'reveal-folder' }), { keywords: ['finder', 'explorer', 'worktree', 'open', 'directory', 'code'] })] : []),
      item('Actions', 'flex-pilot', 'Flex Pilot: do a task on this computer…', () => dispatchAppCommand({ type: 'open-flex-pilot' }), { keywords: ['pilot', 'computer use', 'desktop', 'control', 'automate', 'click', 'screen', 'drive', 'guide'] }),
      item('Actions', 'record-skill', 'Record a skill…', () => dispatchAppCommand({ type: 'open-skill-recorder' }), { keywords: ['skill', 'record', 'teach', 'narrate', 'screen', 'workflow'] }),
      item('Actions', 'housekeeping', 'Approval rules and specialist branches…', () => dispatchAppCommand({ type: 'open-housekeeping' }), { keywords: ['always allow', 'permissions', 'rules', 'approval', 'worktree', 'branch', 'specialist', 'clean up'] }),
      item('Actions', 'memory', 'Agent memory: what it remembers about this project…', () => dispatchAppCommand({ type: 'open-memory' }), { keywords: ['memory', 'remember', 'notes', 'forget', 'preferences', 'learned'] }),
      item('Actions', 'log-watches', 'Log watches and alerts…', () => dispatchAppCommand({ type: 'open-log-watches' }), { keywords: ['server', 'monitor', 'alert', 'logs', 'journal'] }),
      item('Actions', 'remote', 'Remote machines (SSH, WSL)…', () => dispatchAppCommand({ type: 'open-remote' }), { keywords: ['ssh', 'wsl', 'server', 'connect', 'shell', 'terminal', 'remote'] }),
      item('Actions', 'reset-layout', 'Close all docked panes', () => dispatchAppCommand({ type: 'reset-layout' }), { keywords: ['pane', 'layout', 'reset', 'dock', 'close', 'code', 'cowork'] }),
      item('Actions', 'race', 'Race models on a task…', () => dispatchAppCommand({ type: 'open-race' }), { keywords: ['compare', 'models', 'parallel', 'code'] }),
      item('Actions', 'issue', 'Start from an issue…', () => dispatchAppCommand({ type: 'open-issues' }), { keywords: ['github', 'gitlab', 'bug', 'ticket', 'code'] }),
      item('Actions', 'desktop-crew', 'Toggle Desktop Crew companion', () => dispatchAppCommand({ type: 'toggle-crew' }), { keywords: ['pet', 'crew', 'companion', 'floating'] }),
      item('Actions', 'settings', 'Open settings', () => dispatchAppCommand({ type: 'open-settings' }), { hint: '⌘,', keywords: ['preferences'] }),
      item('Actions', 'chats', 'Toggle chats panel', () => dispatchAppCommand({ type: 'toggle-chats' }), { hint: '⌘B', keywords: ['sidebar'] }),
      item('Modes', 'chat', 'Switch to Chat', () => d.onChangeTab('chat')),
      item('Modes', 'cowork', 'Switch to Cowork', () => d.onChangeTab('cowork')),
      item('Modes', 'code', 'Switch to Code', () => d.onChangeTab('code')),
      item('Go to', 'design', 'Design', d.onOpenDesign),
      item('Go to', 'diagram', 'Diagram', d.onOpenDiagram),
      item('Go to', 'datahub', 'DataHub', d.onOpenDatahub),
      item('Go to', 'finance', 'Finance', d.onOpenFinance),
      item('Go to', 'projects', 'Projects', () => d.onNavigatePage('projects')),
      item('Go to', 'schedule', 'Scheduled', () => d.onNavigatePage('schedule'), { keywords: ['cron', 'tasks'] }),
      ...(['system', 'dark', 'light'] as const).map(p => item('Appearance', p, `Theme: ${p[0]!.toUpperCase()}${p.slice(1)}`, () => d.onSetTheme(p), { keywords: ['color', 'mode'] })),
      ...settingsSections.map(s => item('Settings', s.id, s.name, () => dispatchAppCommand({ type: 'open-settings', section: s.id }), { keywords: ['settings'] })),
      ...d.sessions.slice(0, 30).map(s => item('Recent chats', s.name, s.title, () => d.onSelectSession(s.name), s.pinned ? { hint: 'Pinned' } : {})),
    ];
  }, [d.sessions, d.onSelectSession, d.onNewChat, d.onChangeTab, d.onOpenDesign, d.onOpenDiagram, d.onOpenDatahub, d.onOpenFinance, d.onNavigatePage, d.onSetTheme, d.voiceCallSupported, d.sessionNotesBlocked, d.folderToReveal, d.isCodeChat]);
}
