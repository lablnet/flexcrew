import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { activeTasks } from '../../../src/services/tasks/activeTasks.js';
import { clearFinishedBackgroundTasks, listBackgroundTasks, readBackgroundTaskOutput, stopBackgroundTaskById } from '../../../src/services/tasks/taskManager.js';
import { getTasksDir } from '../../../src/paths/flexcrewPaths.js';
import { linkOrSkip } from '../support/links.js';

let root: string;
let home: string | undefined;
beforeEach(() => {
  home = process.env.FLEXCREW_HOME;
  process.env.FLEXCREW_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'task-home-'));
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'task-root-'));
  fs.mkdirSync(getTasksDir(root), { recursive: true });
});
afterEach(() => {
  activeTasks.clear();
  if (home === undefined) delete process.env.FLEXCREW_HOME; else process.env.FLEXCREW_HOME = home;
});

describe('background task output', () => {
  it('returns the end of a known task\'s log, bounded', () => {
    activeTasks.set('t1', { id: 't1', command: 'x', status: 'running' });
    fs.writeFileSync(path.join(getTasksDir(root), 't1.log'), 'a'.repeat(100) + 'THE END');
    expect(readBackgroundTaskOutput(root, 't1')).toMatch(/THE END$/);
    expect(readBackgroundTaskOutput(root, 't1', 10)).toBe('aaaaaTHE END'.slice(-10));
  });

  it('is empty for unknown ids, path tricks, missing files and symlinks', (context) => {
    expect(readBackgroundTaskOutput(root, 'nope')).toBe('');
    activeTasks.set('../evil', { id: '../evil', command: 'x', status: 'running' });
    expect(readBackgroundTaskOutput(root, '../evil')).toBe('');
    activeTasks.set('t2', { id: 't2', command: 'x', status: 'running' });
    expect(readBackgroundTaskOutput(root, 't2')).toBe('');
    const secret = path.join(root, 'secret.txt');
    fs.writeFileSync(secret, 'private');
    linkOrSkip(context, secret, path.join(getTasksDir(root), 't2.log'));
    expect(readBackgroundTaskOutput(root, 't2')).toBe('');
  });
});

describe('clearing finished tasks', () => {
  it('forgets tasks that are not running and keeps the running one', async () => {
    const { clearFinishedBackgroundTasks } = await import('../../../src/services/tasks/taskManager.js');
    activeTasks.set('run', { id: 'run', command: 'sleep', status: 'running', pid: process.pid });
    activeTasks.set('done', { id: 'done', command: 'ls', status: 'completed' });
    activeTasks.set('bad', { id: 'bad', command: 'x', status: 'failed' });
    activeTasks.set('stop', { id: 'stop', command: 'y', status: 'stopped' });
    expect(clearFinishedBackgroundTasks().map(task => task.id)).toEqual(['run']);
  });
});

describe('background tasks scoped to a folder', () => {
  it('lists, stops, clears and reads only the tasks of the folder asked for', () => {
    activeTasks.set('mine', { id: 'mine', command: 'a', root, status: 'completed' });
    activeTasks.set('theirs', { id: 'theirs', command: 'b', root: '/other/project', status: 'completed' });
    activeTasks.set('legacy', { id: 'legacy', command: 'c', status: 'completed' });
    fs.writeFileSync(path.join(getTasksDir(root), 'theirs.log'), 'secret');
    expect(listBackgroundTasks(root).map(task => task.id).sort()).toEqual(['legacy', 'mine']);
    expect(readBackgroundTaskOutput(root, 'theirs')).toBe('');
    expect(stopBackgroundTaskById('theirs', root).message).toMatch(/not found/);
    clearFinishedBackgroundTasks(root);
    expect([...activeTasks.keys()]).toEqual(['theirs']);
  });
});
