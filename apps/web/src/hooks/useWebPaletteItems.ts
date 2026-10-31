import { useMemo } from 'react';
import { useTheme, type PaletteItem } from '@flexcrew/ui';
import type { Chat } from '../lib/types.js';
import type { WebAgentMode } from '../lib/modes.js';

interface PaletteOptions {
  chats: Chat[];
  onNewChat: () => void;
  onOpenChat: (id: string) => void;
  onSelectMode: (mode: WebAgentMode) => void;
  onNavigate: (path: string) => void;
}

/** Command palette entries (⌘K) mirroring desktop's actions, modes, settings, and recent chats. */
export function useWebPaletteItems({ chats, onNewChat, onOpenChat, onSelectMode, onNavigate }: PaletteOptions): PaletteItem[] {
  const theme = useTheme();

  return useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [
      { id: 'new-chat', title: 'New chat', group: 'Actions', hint: '⇧⌘N', keywords: ['create', 'conversation'], run: onNewChat },
      { id: 'mode-chat', title: 'Switch to Chat mode', group: 'Modes', hint: 'General Q&A', run: () => onSelectMode('chat') },
      { id: 'mode-code', title: 'Switch to Code mode', group: 'Modes', hint: 'Workspace & terminal', run: () => onSelectMode('code') },
      { id: 'mode-cowork', title: 'Switch to Cowork mode', group: 'Modes', hint: 'Projects & deliverables', run: () => onSelectMode('cowork') },
      { id: 'nav-design', title: 'Open Design studio', group: 'Workspaces', keywords: ['canvas', 'ui', 'figma'], run: () => onNavigate('/design') },
      { id: 'nav-diagram', title: 'Open Diagram studio', group: 'Workspaces', keywords: ['mermaid', 'flowchart'], run: () => onNavigate('/diagram') },
      { id: 'nav-datahub', title: 'Open DataHub', group: 'Workspaces', keywords: ['datasets', 'scrape', 'templates'], run: () => onNavigate('/datahub') },
      { id: 'nav-finance', title: 'Open Finance', group: 'Workspaces', keywords: ['portfolio', 'stocks', 'fx'], run: () => onNavigate('/finance') },
      { id: 'nav-workspaces', title: 'Open Workspaces', group: 'Workspaces', keywords: ['files', 'editor', 'terminal'], run: () => onNavigate('/workspaces') },
      { id: 'nav-schedules', title: 'Open Scheduled tasks', group: 'Workspaces', keywords: ['cron', 'automation'], run: () => onNavigate('/schedules') },
      { id: 'theme-dark', title: 'Theme: Dark', group: 'Appearance', keywords: ['color'], run: () => theme.setPreference('dark') },
      { id: 'theme-light', title: 'Theme: Light', group: 'Appearance', keywords: ['color'], run: () => theme.setPreference('light') },
      { id: 'theme-system', title: 'Theme: System', group: 'Appearance', keywords: ['os'], run: () => theme.setPreference('system') },
      { id: 'settings-appearance', title: 'Settings: Appearance & Custom Theme', group: 'Settings', keywords: ['font', 'size', 'colors'], run: () => onNavigate('/settings?section=appearance') },
      { id: 'settings-providers', title: 'Settings: Model Providers (BYOK)', group: 'Settings', keywords: ['api key', 'openai', 'anthropic', 'gemini'], run: () => onNavigate('/settings?section=providers') },
      { id: 'settings-history', title: 'Settings: Chat History', group: 'Settings', keywords: ['archive', 'delete'], run: () => onNavigate('/settings?section=history') },
      { id: 'settings-import', title: 'Settings: Import ChatGPT / Claude Data', group: 'Settings', keywords: ['json', 'export'], run: () => onNavigate('/settings?section=import') },
      { id: 'settings-connectors', title: 'Settings: Connectors & MCP', group: 'Settings', keywords: ['oauth', 'github'], run: () => onNavigate('/settings?section=connectors') },
      { id: 'settings-skills', title: 'Settings: Skills', group: 'Settings', keywords: ['skill.md'], run: () => onNavigate('/settings?section=skills') },
      { id: 'settings-voice', title: 'Settings: Voice', group: 'Settings', keywords: ['dictation', 'tts', 'call'], run: () => onNavigate('/settings?section=voice') },
      { id: 'settings-account', title: 'Settings: Account & Privacy', group: 'Settings', keywords: ['profile', 'export'], run: () => onNavigate('/settings?section=account') },
      { id: 'settings-open', title: 'Open Settings', group: 'Settings', hint: '⌘,', run: () => onNavigate('/settings') },
    ];

    for (const chat of chats.slice(0, 12)) {
      items.push({
        id: `chat-${chat.id}`,
        title: chat.title || 'Untitled chat',
        hint: chat.pinned ? 'Pinned' : undefined,
        group: 'Recent chats',
        run: () => onOpenChat(chat.id),
      });
    }
    return items;
  }, [chats, onNewChat, onOpenChat, onSelectMode, onNavigate, theme]);
}
