import type { AppCommand } from '../lib/appCommands.js';
import type { SectionId } from '../components/settings/SettingsPage.js';
import type { PaneId } from '../lib/layout/paneLayout.js';
import { writeChatViewChoice } from '../lib/layout/chatViewStore.js';
import { useAppCommands } from './useAppCommands.js';
import { setSideChatQuestion } from '../lib/sideChat.js';

/** Everything the command router needs from the app shell; each is a small action or a fact, so the router holds no state of its own. */
export interface WorkspaceCommandContext {
  sessionName: string | undefined;
  dockAvailable: boolean;
  isCodeChat: boolean;
  changesDocked: boolean;
  timelineDocked: boolean;
  worktreeFolder: string | undefined;
  showSettings(section?: SectionId): void;
  toggleChats(): void;
  openPalette(): void;
  toggleCrew(): void;
  openDockPane(pane: PaneId): void;
  /** Open the panel beside the chat if it is closed, or close it. */
  togglePanel(): void;
  showPane(pane: PaneId): void;
  resetLayout(): void;
  showChangesFile(file: string): void;
  chooseChatBeside(chat: string): void;
  /** Open a chat by name; the shell ignores names that belong to no saved chat. */
  openChat(chat: string): void;
  /** Show Side Chat (its tab in the panel, or its column) without closing it when it is open. */
  openSideChat(): void;
  startTask(command: Extract<AppCommand, { type: 'start-task' }>): void;
  open: { changes(): void; timeline(): void; skillRecorder(): void; remote(): void; race(): void; issues(): void; memory(): void; housekeeping(): void; logWatches(): void };
}

/** Routes cross-component app commands (`lib/appCommands.ts`) to the shell's actions. */
export function useWorkspaceCommands(context: WorkspaceCommandContext): void {
  useAppCommands(command => {
    switch (command.type) {
      case 'open-settings': context.showSettings(command.section); return;
      case 'toggle-chats': context.toggleChats(); return;
      case 'open-palette': context.openPalette(); return;
      case 'toggle-crew': context.toggleCrew(); return;
      case 'open-changes':
        if (!context.dockAvailable) return;
        // Docked: bring its tab to the front instead of opening a second copy.
        if (context.changesDocked) context.openDockPane('changes'); else context.open.changes();
        if (command.file) context.showChangesFile(command.file);
        return;
      case 'open-timeline':
        if (context.timelineDocked) context.openDockPane('timeline'); else context.open.timeline();
        return;
      case 'show-chat-beside':
        if (!context.dockAvailable) return;
        if (command.chat) { context.chooseChatBeside(command.chat); writeChatViewChoice(context.sessionName, command.chat); }
        context.showPane('chat');
        return;
      case 'open-chat': context.openChat(command.chat); return;
      case 'ask-in-side-chat':
        setSideChatQuestion(command.text);
        context.openSideChat();
        return;
      case 'toggle-panel': if (context.dockAvailable) context.togglePanel(); return;
      // The agent opened the browser (or the user asked to see it): it is a tab of the panel.
      case 'open-browser': if (context.dockAvailable) context.showPane('browser'); return;
      case 'open-pane':
        if (command.pane === 'project' && !context.isCodeChat) return;
        if (context.dockAvailable) context.showPane(command.pane);
        return;
      case 'reveal-folder':
        if (context.isCodeChat && context.worktreeFolder) void window.agentApi.showItemInFolder(context.worktreeFolder);
        return;
      case 'reset-layout': context.resetLayout(); return;
      case 'open-skill-recorder': context.open.skillRecorder(); return;
      // The Flex Pilot bar is its own window, opened by the host.
      case 'open-flex-pilot': void window.agentApi.flexPilotShowBar().catch(() => {}); return;
      case 'open-remote': context.open.remote(); return;
      case 'open-log-watches': context.open.logWatches(); return;
      case 'open-memory': context.open.memory(); return;
      case 'open-housekeeping': context.open.housekeeping(); return;
      case 'open-race': context.open.race(); return;
      case 'open-issues': context.open.issues(); return;
      case 'start-task': context.startTask(command); return;
      default: return;
    }
  });
}
