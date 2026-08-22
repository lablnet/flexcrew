/**
 * Desktop side of the Tests pane. The rules live in core (`TestRunManager`); this decides which
 * chat and folder are meant, and refuses what must not run here. A run starts only from the
 * user's click in the app window (`tests:run`), never from an agent tool.
 */
import type { IpcMainInvokeEvent } from 'electron';
import { chooseTestCommand, type OfferedTestCommand } from '@flexcrew/core/services/testing/testCommands.js';
import type { RemoteConnection } from '@flexcrew/core/services/remote/connection.js';
import type { TestRunManager, TestRunState } from '@flexcrew/core/services/testing/testRunManager.js';

export const TEST_RUN_EVENT_CHANNEL = 'tests:event';

export interface TestRunChat {
  sessionName: string;
  /** The chat's folder (its worktree when it has one). */
  folder: string | null;
  /** A Code chat; Cowork runs commands in a VM and has no Tests pane. */
  isCode: boolean;
  /** The chat works in a folder on another machine. */
  remote: boolean;
  /** That machine; without it a remote chat cannot run tests. */
  connection?: RemoteConnection | null;
}

export interface TestRunHostDeps {
  manager(): TestRunManager;
  /** Tests of chats on a saved machine: its manager, and the commands its project offers (read there). */
  remote?: {
    manager(connection: RemoteConnection): TestRunManager;
    commands(connection: RemoteConnection, folder: string): Promise<{ commands: Array<OfferedTestCommand & { script?: string }>; problem?: string }>;
  };
  currentChat(): TestRunChat | null;
  send(channel: string, payload: unknown): void;
}

type Handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

/** Where tests may run for this chat, or the reason they may not. Throws a message the user can read. */
export function planTestRun(chat: TestRunChat | null): { owner: string; cwd: string; connection?: RemoteConnection } {
  if (!chat) throw new Error('Open a chat first.');
  if (!chat.isCode) throw new Error('Tests can be run from Code chats.');
  if (chat.remote && !chat.connection) throw new Error('This chat works on another machine that is not connected. Run its tests in the terminal there.');
  if (!chat.folder) throw new Error('Choose a folder for this chat first.');
  return { owner: chat.sessionName, cwd: chat.folder, ...(chat.remote && chat.connection ? { connection: chat.connection } : {}) };
}

function requireName(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !value || value.length > 200) throw new Error('Invalid test name.');
  return value;
}

export function registerTestRunHandlers(handle: Handle, deps: TestRunHostDeps): void {
  const forwarded = new Set<TestRunManager>();
  /** Every manager's events go to the window once, whichever machine a chat is on. */
  const forward = (instance: TestRunManager): TestRunManager => {
    if (!forwarded.has(instance)) {
      forwarded.add(instance);
      instance.subscribe(state => deps.send(TEST_RUN_EVENT_CHANNEL, state));
    }
    return instance;
  };
  const managerFor = (chat: TestRunChat | null): TestRunManager => (
    chat?.remote && chat.connection && deps.remote ? forward(deps.remote.manager(chat.connection)) : forward(deps.manager())
  );

  handle('tests:commands', async (): Promise<{ commands: OfferedTestCommand[]; problem?: string }> => {
    const chat = deps.currentChat();
    if (!chat?.isCode || !chat.folder) return { commands: [] };
    if (chat.remote) {
      if (!chat.connection || !deps.remote) return { commands: [] };
      return deps.remote.commands(chat.connection, chat.folder);
    }
    return forward(deps.manager()).commands(chat.folder);
  });

  handle('tests:state', (): TestRunState => {
    const chat = deps.currentChat();
    return managerFor(chat).snapshot(chat?.sessionName ?? '');
  });

  handle('tests:run', async (_event, name: unknown, failure?: unknown): Promise<TestRunState> => {
    const chat = deps.currentChat();
    const plan = planTestRun(chat);
    // Only a position in the last run's failures can be named: the command is built in core, never sent from here.
    if (failure !== undefined && failure !== null && (typeof failure !== 'number' || !Number.isInteger(failure) || failure < 0 || failure > 1000)) throw new Error('Invalid failed test.');
    const only = typeof failure === 'number' ? { failure } : undefined;
    const wanted = requireName(name);
    if (!plan.connection) return forward(deps.manager()).start(plan.owner, plan.cwd, wanted, only);
    // A project on another machine: the commands were read there; the run happens there.
    const { commands, problem } = await deps.remote!.commands(plan.connection, plan.cwd);
    if (problem) throw new Error(problem);
    const choice = chooseTestCommand(commands, wanted);
    if (!choice.ok) throw new Error(choice.reason);
    const chosen = choice.command as OfferedTestCommand & { script?: string };
    return managerFor(chat).startCommand(plan.owner, plan.cwd, { name: chosen.name, command: chosen.command, script: chosen.script }, only);
  });

  handle('tests:stop', (): TestRunState => {
    const chat = deps.currentChat();
    if (!chat) throw new Error('Open a chat first.');
    const instance = managerFor(chat);
    instance.stop(chat.sessionName);
    return instance.snapshot(chat.sessionName);
  });
}
