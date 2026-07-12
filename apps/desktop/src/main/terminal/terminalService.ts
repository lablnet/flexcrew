/**
 * Desktop adapter for the user's terminal: IPC routes and event forwarding over the core
 * `TerminalManager`. Rules live in `terminalRequests.ts` (who, where) and core (limits, lifetime).
 * A command starts only from the user's click in the app window, never from an agent tool.
 */
import type { IpcMainInvokeEvent } from 'electron';
import { configureTerminalShells, getTerminalManager } from '@flexcrew/core/services/terminal/runtime.js';
import { ptyShellFactory } from './ptyShell.js';
import type { TerminalSnapshot, TerminalTabInfo } from '@flexcrew/core/types/terminal.js';
import {
  optionalSize,
  optionalTabId,
  planTerminalRun,
  requireCommand,
  requireInput,
  requireSize,
  requireTabId,
  type TerminalChat,
} from './terminalRequests.js';

export const TERMINAL_EVENT_CHANNEL = 'terminal:event';

export interface TerminalHostDeps {
  /** The chat that is open in the app window. */
  currentChat(): TerminalChat | null;
  send(channel: string, payload: unknown): void;
}

type Handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

export function registerTerminalHandlers(handle: Handle, deps: TerminalHostDeps): void {
  let forwarding = false;
  /** Subscribe on first use so an app that never opens a terminal never creates the manager. */
  const manager = () => {
    // Code chats get a real interactive shell; set before the manager is first created.
    if (!forwarding) configureTerminalShells(ptyShellFactory);
    const instance = getTerminalManager();
    if (!forwarding) {
      forwarding = true;
      instance.subscribe(event => deps.send(TERMINAL_EVENT_CHANNEL, event));
    }
    return instance;
  };
  const owner = (): string => {
    const chat = deps.currentChat();
    if (!chat) throw new Error('Open a chat first.');
    return chat.sessionName;
  };

  handle('terminal:run', (_event, command: unknown, tabId: unknown): TerminalTabInfo => {
    const line = requireCommand(command);
    const plan = planTerminalRun(deps.currentChat());
    return manager().run(plan.owner, plan.cwd, line, { tabId: optionalTabId(tabId), target: plan.target });
  });

  // A new shell tab (the "+" button). Only where commands run on this computer.
  handle('terminal:open', (_event, cols: unknown, rows: unknown): TerminalTabInfo => {
    const plan = planTerminalRun(deps.currentChat());
    if (plan.target !== 'host') throw new Error('Cowork commands run in the VM, one at a time. Use Run on a command to start one.');
    return manager().openShell(plan.owner, plan.cwd, { cols: optionalSize(cols), rows: optionalSize(rows) });
  });

  handle('terminal:resize', (_event, tabId: unknown, cols: unknown, rows: unknown) => {
    manager().resize(owner(), requireTabId(tabId), requireSize(cols), requireSize(rows));
  });

  handle('terminal:snapshot', (): TerminalSnapshot => {
    const chat = deps.currentChat();
    return chat ? manager().snapshot(chat.sessionName) : { tabs: [], output: {} };
  });

  handle('terminal:input', (_event, tabId: unknown, data: unknown) => {
    manager().write(owner(), requireTabId(tabId), requireInput(data));
  });

  handle('terminal:stop', (_event, tabId: unknown) => {
    manager().stop(owner(), requireTabId(tabId));
  });

  handle('terminal:close-tab', (_event, tabId: unknown) => {
    manager().closeTab(owner(), requireTabId(tabId));
  });
}
