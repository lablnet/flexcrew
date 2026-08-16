/**
 * Desktop side of the Tests pane. The rules live in core (`TestRunManager`); this decides which
 * chat and folder are meant, and refuses what must not run here. A run starts only from the
 * user's click in the app window (`tests:run`), never from an agent tool.
 */
import type { IpcMainInvokeEvent } from 'electron';
import type { OfferedTestCommand } from '@flexcrew/core/services/testing/testCommands.js';
import type { TestRunManager, TestRunState } from '@flexcrew/core/services/testing/testRunManager.js';

export const TEST_RUN_EVENT_CHANNEL = 'tests:event';

export interface TestRunChat {
  sessionName: string;
  /** The chat's folder (its worktree when it has one). */
  folder: string | null;
  /** A Code chat; Cowork runs commands in a VM and has no Tests pane. */
  isCode: boolean;
  /** The chat works in a folder on another machine, which this computer cannot run tests in. */
  remote: boolean;
}

export interface TestRunHostDeps {
  manager(): TestRunManager;
  currentChat(): TestRunChat | null;
  send(channel: string, payload: unknown): void;
}

type Handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

/** Where tests may run for this chat, or the reason they may not. Throws a message the user can read. */
export function planTestRun(chat: TestRunChat | null): { owner: string; cwd: string } {
  if (!chat) throw new Error('Open a chat first.');
  if (!chat.isCode) throw new Error('Tests can be run from Code chats.');
  if (chat.remote) throw new Error('This chat works on another machine. Run its tests in the terminal there.');
  if (!chat.folder) throw new Error('Choose a folder for this chat first.');
  return { owner: chat.sessionName, cwd: chat.folder };
}

function requireName(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !value || value.length > 200) throw new Error('Invalid test name.');
  return value;
}

export function registerTestRunHandlers(handle: Handle, deps: TestRunHostDeps): void {
  let forwarding = false;
  const manager = (): TestRunManager => {
    const instance = deps.manager();
    if (!forwarding) {
      forwarding = true;
      instance.subscribe(state => deps.send(TEST_RUN_EVENT_CHANNEL, state));
    }
    return instance;
  };

  handle('tests:commands', (): { commands: OfferedTestCommand[]; problem?: string } => {
    const chat = deps.currentChat();
    if (!chat?.isCode || chat.remote || !chat.folder) return { commands: [] };
    return manager().commands(chat.folder);
  });

  handle('tests:state', (): TestRunState => {
    const chat = deps.currentChat();
    return manager().snapshot(chat?.sessionName ?? '');
  });

  handle('tests:run', (_event, name: unknown, failure?: unknown): TestRunState => {
    const plan = planTestRun(deps.currentChat());
    // Only a position in the last run's failures can be named: the command is built in core, never sent from here.
    if (failure !== undefined && failure !== null && (typeof failure !== 'number' || !Number.isInteger(failure) || failure < 0 || failure > 1000)) throw new Error('Invalid failed test.');
    return manager().start(plan.owner, plan.cwd, requireName(name), typeof failure === 'number' ? { failure } : undefined);
  });

  handle('tests:stop', (): TestRunState => {
    const chat = deps.currentChat();
    if (!chat) throw new Error('Open a chat first.');
    manager().stop(chat.sessionName);
    return manager().snapshot(chat.sessionName);
  });
}
