/**
 * Commands that outlast their time limit, with real processes: the host executor hands a running
 * command over instead of stopping it, and the background-command service keeps its output and
 * tells the chat when it ends.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { runOnHost } from '../../../src/execution/hostExecutor.js';
import { adoptRunningCommand, startBackgroundCommand } from '../../../src/services/tasks/backgroundCommands.js';
import { forgetBackgroundWork, hasBackgroundWork, pendingFinishedWork } from '../../../src/services/agent/backgroundWork.js';
import { activeTasks } from '../../../src/services/tasks/activeTasks.js';
import { readBackgroundTaskOutput, stopBackgroundTaskById } from '../../../src/services/tasks/taskManager.js';
import type { CommandResult, RunningCommand } from '../../../src/types/execution.js';

const posix = process.platform !== 'win32';
let root: string;
let home: string;
const savedHome = process.env.FLEXCREW_HOME;

async function until(condition: () => boolean, what: string): Promise<void> {
  for (let waited = 0; waited < 8000; waited += 25) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting: ${what}`);
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bg-commands-')));
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'bg-home-'));
  process.env.FLEXCREW_HOME = home;
  activeTasks.clear();
  forgetBackgroundWork('code-1');
});
afterEach(() => {
  for (const task of activeTasks.values()) if (task.status === 'running') stopBackgroundTaskById(task.id);
  if (savedHome === undefined) delete process.env.FLEXCREW_HOME; else process.env.FLEXCREW_HOME = savedHome;
  for (const dir of [root, home]) fs.rmSync(dir, { recursive: true, force: true });
});

describe.runIf(posix)('a host command at its time limit', () => {
  it('is stopped when nobody takes it over', async () => {
    const started = Date.now();
    const result = await runOnHost('echo early; sleep 5; echo late', { cwd: root, timeout: 0.3, tier: 'host' });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result.stdout).toContain('early');
    expect(result.stdout).not.toContain('late');
    expect(result.backgroundTaskId).toBeUndefined();
  });

  it('keeps running when it is taken over, and the caller gets its output so far at once', async () => {
    let handed: RunningCommand | undefined;
    const started = Date.now();
    const result = await runOnHost('echo early; sleep 0.6; echo late', {
      cwd: root, timeout: 0.2, tier: 'host',
      atTimeLimit: (running): CommandResult => { handed = running; return { exitCode: 0, stdout: running.stdout, stderr: running.stderr, tier: 'host', backgroundTaskId: 'task_x' }; },
    });
    expect(Date.now() - started).toBeLessThan(550);
    expect(result).toMatchObject({ backgroundTaskId: 'task_x', stdout: 'early\n' });
    // The process was not stopped: it ends by itself, with success.
    const code = await new Promise<number | null>((resolve) => handed!.child.once('close', resolve));
    expect(code).toBe(0);
  });

  it('is not handed over when it ends before the limit', async () => {
    let asked = false;
    const result = await runOnHost('echo quick', { cwd: root, timeout: 5, tier: 'host', atTimeLimit: () => { asked = true; return null; } });
    expect(result).toMatchObject({ exitCode: 0, stdout: 'quick\n' });
    expect(asked).toBe(false);
  });
});

describe.runIf(posix)('a command taken over into the background', () => {
  const adopt = (command: string, timeout = 0.2) => runOnHost(command, {
    cwd: root, timeout, tier: 'host',
    atTimeLimit: (running): CommandResult => ({ exitCode: 0, stdout: running.stdout, stderr: running.stderr, tier: 'host', backgroundTaskId: adoptRunningCommand({ command, root, owner: 'code-1' }, running).id }),
  });

  it('keeps what it printed before and after, and tells its chat when it ends', async () => {
    const result = await adopt('echo early; sleep 0.5; echo late');
    const taskId = result.backgroundTaskId!;
    expect(activeTasks.get(taskId)).toMatchObject({ command: 'echo early; sleep 0.5; echo late', status: 'running', root });
    // A command never makes its chat count as working.
    expect(hasBackgroundWork('code-1')).toBe(false);
    expect(pendingFinishedWork('code-1')).toEqual([]);

    await until(() => pendingFinishedWork('code-1').length === 1, 'the command to end');
    expect(activeTasks.get(taskId)!.status).toBe('completed');
    const [finished] = pendingFinishedWork('code-1');
    expect(finished).toMatchObject({ id: taskId, kind: 'task', outcome: 'finished', title: 'echo early; sleep 0.5; echo late' });
    expect(finished.text).toBe('early\nlate\n');
    expect(readBackgroundTaskOutput(root, taskId)).toBe('early\nlate\n');
  });

  it('reports a command that fails later as failed', async () => {
    await adopt('sleep 0.4; echo broke >&2; exit 3');
    await until(() => pendingFinishedWork('code-1').length === 1, 'the command to fail');
    expect(pendingFinishedWork('code-1')[0]).toMatchObject({ outcome: 'failed', text: 'broke\n' });
  });

  it('reports nothing when it is stopped', async () => {
    const result = await adopt('sleep 30');
    const taskId = result.backgroundTaskId!;
    expect(stopBackgroundTaskById(taskId, root).ok).toBe(true);
    await until(() => { try { process.kill(activeTasks.get(taskId)!.pid!, 0); return false; } catch { return true; } }, 'the process to end');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(pendingFinishedWork('code-1')).toEqual([]);
    expect(activeTasks.get(taskId)!.status).toBe('stopped');
  });
});

describe.runIf(posix)('a command started in the background', () => {
  it('runs detached, logs its output and tells its chat when it ends', async () => {
    const task = await startBackgroundCommand({ command: 'echo started; sleep 0.3; echo finished', root, owner: 'code-1' });
    expect(task.status).toBe('running');
    await until(() => pendingFinishedWork('code-1').length === 1, 'the command to end');
    expect(pendingFinishedWork('code-1')[0]).toMatchObject({ id: task.id, outcome: 'finished', text: 'started\nfinished\n' });
  });

  it('gives two commands started together different ids', async () => {
    const [a, b] = await Promise.all([
      startBackgroundCommand({ command: 'true', root }),
      startBackgroundCommand({ command: 'true', root }),
    ]);
    expect(a.id).not.toBe(b.id);
  });
});
