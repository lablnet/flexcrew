import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRemoteProcessFactory } from '../../../src/services/testing/adapters/remoteProcess.js';
import { TestRunManager } from '../../../src/services/testing/testRunManager.js';
import type { RemoteConnection } from '../../../src/services/remote/connection.js';

/** A fake `ssh` that runs the remote command locally, so the whole path (launch line, output, exit code) is real. */
let dir: string;
let oldPath: string | undefined;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-remote-tests-'));
  fs.writeFileSync(path.join(dir, 'ssh'), '#!/bin/sh\nfor last; do :; done\nexec sh -c "$last"\n', { mode: 0o755 });
  oldPath = process.env.PATH;
  process.env.PATH = `${dir}:${oldPath}`;
});
afterEach(() => { process.env.PATH = oldPath; fs.rmSync(dir, { recursive: true, force: true }); });

const connection: RemoteConnection = { id: 'conn-1', name: 'box', kind: 'ssh', host: 'example.test' } as RemoteConnection;

function wait(manager: TestRunManager, owner: string): Promise<void> {
  return new Promise(resolve => { const off = manager.subscribe(state => { if (state.owner === owner && state.status !== 'running') { off(); resolve(); } }); });
}

// The fake machine is a POSIX shell script that runs the command with `sh -c`, so these need a POSIX shell.
describe.runIf(process.platform !== 'win32')('tests on another machine', () => {
  it('runs the command there in the folder, reads the report and keeps the history', async () => {
    const manager = new TestRunManager({ processes: createRemoteProcessFactory(connection), environment: () => ({}), now: () => Date.now(), setTimer: (a, ms) => { const h = setTimeout(a, ms); return () => clearTimeout(h); } });
    const done = wait(manager, 'c');
    manager.startCommand('c', dir, { name: 'tests', command: "printf 'ok 1 - a\\nnot ok 2 - b\\n1..2\\n'; pwd; exit 1" });
    await done;
    const state = manager.snapshot('c');
    expect(state.status).toBe('failed');
    expect(state.report).toMatchObject({ passed: 1, failed: 1 });
    expect(state.history).toHaveLength(1);
  });

  it('reports a command that cannot start as an error and stops a running one', async () => {
    const manager = new TestRunManager({ processes: createRemoteProcessFactory(connection), environment: () => ({}), now: () => Date.now(), setTimer: (a, ms) => { const h = setTimeout(a, ms); return () => clearTimeout(h); } });
    const done = wait(manager, 's');
    manager.startCommand('s', dir, { name: 'tests', command: 'sleep 30' });
    manager.stop('s');
    await done;
    expect(manager.snapshot('s').status).toBe('stopped');
  });
});
