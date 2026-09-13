import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { shellQuote } from '../../../src/services/remote/connection.js';
import { atomicWriteLine, fileSizeLine, realpathLine, transportProblem } from '../../../src/services/remote/remotePosix.js';
import { remoteRepoAccess } from '../../../src/services/remote/repoAccess.js';
import { RemoteIo, type SyncRemoteRun } from '../../../src/services/remote/remoteIo.js';

const posix = process.platform !== 'win32';
const shell: SyncRemoteRun = (command, input) => {
  const result = spawnSync('sh', ['-c', command], { input });
  return { code: result.status ?? 1, stdout: result.stdout ?? Buffer.alloc(0), stderr: result.stderr?.toString('utf8') ?? '' };
};
let dir: string;
beforeEach(() => { dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-posix-'))); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe.runIf(posix)('the commands both remote file layers share', () => {
  it('measures a regular file from its metadata and refuses a folder', () => {
    fs.writeFileSync(path.join(dir, 'a.txt'), 'x'.repeat(42));
    expect(shell(fileSizeLine(shellQuote(path.join(dir, 'a.txt')))).stdout.toString().trim()).toBe('42');
    expect(shell(fileSizeLine(shellQuote(dir))).code).not.toBe(0);
  });

  it('measures a file in a folder with an awkward name and binary contents through both layers', () => {
    const awkward = path.join(dir, "it's a file $(x).bin");
    const bytes = Buffer.from([0, 1, 2, 255, 254, 10, 13, 0]);
    const access = remoteRepoAccess(shell);
    access.writeFileAtomic(awkward, bytes);
    expect(fs.readFileSync(awkward)).toEqual(bytes);
    expect(access.readFile(awkward)).toEqual(bytes);
    expect(access.sizeOf(awkward)).toBe(bytes.length);
    expect(access.kindOf(awkward)).toBe('file');
    new RemoteIo(shell).writeFileSync(awkward, 'text now');
    expect(fs.readFileSync(awkward, 'utf8')).toBe('text now');
    expect(new RemoteIo(shell).readFileSync(awkward)).toBe('text now');
    expect(fs.readdirSync(dir).filter(name => name.startsWith('.flexcrew-'))).toEqual([]);
  });

  it('gives a new file mode 644, keeps the mode of one it replaces, and says a missing path is not real', () => {
    const fresh = path.join(dir, 'fresh.txt');
    shell(atomicWriteLine(shellQuote(fresh), shellQuote(dir)), Buffer.from('a'));
    expect(fs.statSync(fresh).mode & 0o777).toBe(0o644);
    const script = path.join(dir, 'run.sh');
    fs.writeFileSync(script, '#!/bin/sh\n', { mode: 0o755 });
    shell(atomicWriteLine(shellQuote(script), shellQuote(dir)), Buffer.from('#!/bin/sh\necho 2\n'));
    expect(fs.statSync(script).mode & 0o777).toBe(0o755);
    expect(shell(realpathLine(shellQuote(path.join(dir, 'nope')))).code).not.toBe(0);
    expect(shell(realpathLine(shellQuote(dir))).stdout.toString().trim()).toBe(dir);
  });
});

describe('transportProblem', () => {
  it('recognises a failed connection (ssh exits 255) and nothing else', () => {
    expect(transportProblem({ code: 255, stderr: 'ssh: connect to host x port 22: Connection refused\n' })).toContain('could not be reached');
    expect(transportProblem({ code: 255, stderr: 'some other failure' })).toBeNull();
    expect(transportProblem({ code: 1, stderr: 'ssh: connect refused' })).toBeNull();
  });
});
