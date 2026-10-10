/**
 * The helper `run_shell` and the workflow tools share for commands that take long, with real
 * processes: a command past its time limit is kept on the host where a chat can be told later,
 * and stopped as before everywhere else.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import '../../../src/tools/registry.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import { forgetBackgroundWork, pendingFinishedWork, subscribeFinishedWork } from '../../../src/services/agent/backgroundWork.js';
import { activeTasks, watchedTasks } from '../../../src/services/tasks/activeTasks.js';
import { stopBackgroundTaskById } from '../../../src/services/tasks/taskManager.js';
import { runKeepingLongCommand, runsOnHost, startInBackground } from '../../../src/tools/workflow/longCommand.js';

const posix = process.platform !== 'win32';
let root: string;
let home: string;
let stopListening = () => {};
const savedHome = process.env.FLEXCREW_HOME;

const workspace = () => ({ root }) as any;
/** Runs `action` as a tool call of a chat's agent. */
function asAgent<T>(config: Record<string, unknown>, action: () => Promise<T>): Promise<T> {
  return withParentAgentContext({ agent: { sessionName: 'code-1', config: { projectRoot: root, ...config } }, role: 'coding', agentMode: config.agentMode ?? 'build' } as any, action);
}
async function until(condition: () => boolean, what: string): Promise<void> {
  for (let waited = 0; waited < 8000; waited += 25) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting: ${what}`);
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'long-command-')));
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'long-home-'));
  process.env.FLEXCREW_HOME = home;
  activeTasks.clear();
  watchedTasks.clear();
  forgetBackgroundWork('code-1');
  // A host that wakes chats is listening, as in the desktop app.
  stopListening = subscribeFinishedWork(() => {});
});
afterEach(() => {
  stopListening();
  for (const task of activeTasks.values()) if (task.status === 'running') stopBackgroundTaskById(task.id);
  if (savedHome === undefined) delete process.env.FLEXCREW_HOME; else process.env.FLEXCREW_HOME = savedHome;
  for (const dir of [root, home]) fs.rmSync(dir, { recursive: true, force: true });
});

describe.runIf(posix)('a tool command that takes longer than its time limit', () => {
  const host = { agentMode: 'build', role: 'coding' };

  it('is kept running on the host and reported to the chat when it ends', async () => {
    const outcome = await asAgent(host, () => runKeepingLongCommand('echo started; sleep 0.6; echo all-passed', workspace(), 0.2));
    expect(outcome.moved).toMatch(/^\[MOVED TO BACKGROUND\] The command was still running after 0\.2 seconds/);
    expect(outcome.moved).toContain('started');
    expect(outcome.moved).not.toContain('all-passed');
    await until(() => pendingFinishedWork('code-1').length === 1, 'the command to end');
    expect(pendingFinishedWork('code-1')[0]).toMatchObject({ kind: 'task', outcome: 'finished', text: 'started\nall-passed\n' });
  });

  it('returns the result as usual when the command ends in time', async () => {
    const outcome = await asAgent(host, () => runKeepingLongCommand('echo quick', workspace(), 5));
    expect(outcome.moved).toBeUndefined();
    expect(outcome.result).toMatchObject({ exitCode: 0, stdout: 'quick\n' });
    expect(pendingFinishedWork('code-1')).toEqual([]);
  });

  it('is stopped as before where no host can tell the chat later', async () => {
    stopListening();
    const started = Date.now();
    const outcome = await asAgent(host, () => runKeepingLongCommand('sleep 5; echo late', workspace(), 0.2));
    expect(Date.now() - started).toBeLessThan(3000);
    expect(outcome.moved).toBeUndefined();
    expect(outcome.result.stdout).not.toContain('late');
    expect([...activeTasks.values()]).toEqual([]);
  });

  it('starts a command in the background on the host, and refuses where commands do not run on this computer', async () => {
    const started = await asAgent(host, () => startInBackground('sleep 0.2; echo bg-done', workspace()));
    expect(started).toMatch(/^\[STARTED\] The command is running in the background as task_/);
    await until(() => pendingFinishedWork('code-1').length === 1, 'the background command to end');

    const cowork = { agentMode: 'cowork', role: 'cowork' };
    expect(await asAgent(cowork, async () => runsOnHost(workspace()))).toBe(false);
    expect(await asAgent(cowork, () => startInBackground('echo x', workspace()))).toMatch(/^\[ERROR\] run_in_background is for commands that run on this computer/);
  });
});
