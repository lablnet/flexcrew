import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RemoteIo, type SyncRemoteRun } from '../../../src/services/remote/remoteIo.js';
import { Workspace } from '../../../src/workspace/Workspace.js';

/** A local shell stands in for the remote machine: the same command lines, run for real. */
const localShell: SyncRemoteRun = (command, input) => {
  const result = spawnSync('sh', ['-c', command], { input });
  return { code: result.status ?? 1, stdout: result.stdout ?? Buffer.alloc(0), stderr: result.stderr?.toString('utf8') ?? '' };
};

let root: string;
let outside: string;
let commands: string[];
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rws-')));
  outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rws-out-')));
  commands = [];
  fs.mkdirSync(path.join(root, 'src'));
  fs.mkdirSync(path.join(root, 'node_modules', 'dep'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'a.ts'), 'export const needle = 1;\nconst other = 2;\n');
  fs.writeFileSync(path.join(root, 'src', 'b.md'), 'a Needle in prose\n');
  fs.writeFileSync(path.join(root, 'node_modules', 'dep', 'x.js'), 'needle');
  fs.writeFileSync(path.join(root, '.gitignore'), 'secret.txt\n');
  fs.writeFileSync(path.join(root, 'secret.txt'), 'needle secret');
  fs.writeFileSync(path.join(root, '.hidden'), 'needle hidden');
  fs.writeFileSync(path.join(outside, 'private.txt'), 'private');
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

const remote = () => new Workspace(root, true, undefined, [], new RemoteIo((command, input) => { commands.push(command); return localShell(command, input); }));

// The fake machine is a POSIX shell script that runs the command with `sh -c`, so these need a POSIX shell.
describe.runIf(process.platform !== 'win32')('a workspace on a remote machine', () => {
  it('reads, writes and edits files with the same results and diffs as a local one', () => {
    const workspace = remote();
    expect(workspace.remote).toBe(true);
    expect(workspace.readFile('src/a.ts')).toContain('needle');
    expect(workspace.readFile('src/a.ts', 1)).toContain('truncated');
    expect(workspace.readFile('nope.ts')).toContain('[ERROR] File not found');

    const written = workspace.writeFile('src/new/deep.txt', 'hello\n');
    expect(written).toContain('[OK] Wrote src/new/deep.txt');
    expect(fs.readFileSync(path.join(root, 'src', 'new', 'deep.txt'), 'utf8')).toBe('hello\n');
    expect(fs.readdirSync(path.join(root, 'src', 'new')).filter(name => name.startsWith('.flexcrew-'))).toEqual([]);

    const edited = workspace.editFile('src/a.ts', 'needle = 1', 'needle = 2');
    expect(edited).toContain('[OK] Edited src/a.ts');
    expect(edited).toContain('-export const needle = 1;');
    expect(fs.readFileSync(path.join(root, 'src', 'a.ts'), 'utf8')).toContain('needle = 2');
    expect(workspace.editFile('src/a.ts', 'absent', 'x')).toContain('old_string not found');
  });

  it('lists files in one command, hiding ignored and hidden files like the local workspace', () => {
    const workspace = remote();
    let before = commands.length;
    const listed = workspace.listFiles();
    expect(listed).toEqual(['src/a.ts', 'src/b.md']);
    const forFew = commands.length - before;
    for (let i = 0; i < 40; i++) fs.writeFileSync(path.join(root, 'src', `f${i}.txt`), 'x');
    before = commands.length;
    expect(workspace.listFiles()).toHaveLength(42);
    expect(commands.length - before, 'the number of commands does not grow with the number of files').toBe(forFew);
    for (let i = 0; i < 40; i++) fs.rmSync(path.join(root, 'src', `f${i}.txt`));
    expect(workspace.listFiles(undefined, true)).toContain('.hidden');
    expect(workspace.listFiles(undefined, true)).not.toContain('secret.txt');
    expect(workspace.listFiles('src', false, 1)).toEqual(['src/a.ts', 'src/b.md']);
    expect(workspace.tree(2)).toContain('src/');
  });

  it('searches in one command, case-insensitively, skipping ignored folders and files, and honouring the glob', () => {
    const workspace = remote();
    const before = commands.length;
    const hits = workspace.search('NEEDLE');
    expect(commands.length - before).toBeLessThanOrEqual(2);
    expect(hits.slice().sort()).toEqual(['src/a.ts:1: export const needle = 1;', 'src/b.md:1: a Needle in prose']);
    expect(hits.some(hit => hit.startsWith('node_modules') || hit.startsWith('secret.txt') || hit.startsWith('.hidden'))).toBe(false);
    expect(workspace.search('needle', '*.md')).toEqual(['src/b.md:1: a Needle in prose']);
    expect(workspace.search('zzz-none')).toEqual([]);
  });

  it('keeps the agent inside the folder: other paths and symlinks out of it are refused', () => {
    fs.symlinkSync(outside, path.join(root, 'escape'));
    const workspace = remote();
    expect(workspace.readFile(path.join(outside, 'private.txt'))).toContain('[ERROR]');
    expect(workspace.readFile('escape/private.txt')).toContain('[ERROR]');
    expect(workspace.writeFile('escape/new.txt', 'x')).toContain('[ERROR]');
    expect(fs.existsSync(path.join(outside, 'new.txt'))).toBe(false);
    expect(workspace.readFile('../' + path.basename(outside) + '/private.txt')).toContain('[ERROR]');
  });

  it('says so when the machine cannot be reached instead of pretending a file is missing', () => {
    const unreachable = new RemoteIo(() => ({ code: 255, stdout: Buffer.alloc(0), stderr: 'ssh: connect to host x port 22: Connection refused' }));
    expect(() => new Workspace(root, true, undefined, [], unreachable)).toThrow(/could not be reached/);
  });

  it('quotes awkward names', () => {
    const workspace = remote();
    expect(workspace.writeFile("src/it's $(x) \"q\".txt", 'ok')).toContain('[OK]');
    expect(fs.readFileSync(path.join(root, 'src', `it's $(x) "q".txt`), 'utf8')).toBe('ok');
    expect(workspace.readFile("src/it's $(x) \"q\".txt")).toBe('ok');
  });
});

describe.runIf(process.platform !== 'win32')('RemoteIo writes and real paths', () => {
  it('keeps the permission bits of a file it replaces, and creates a new file normally', () => {
    const io = new RemoteIo(localShell);
    const script = path.join(root, 'run.sh');
    fs.writeFileSync(script, '#!/bin/sh\necho 1\n', { mode: 0o755 });
    io.writeFileSync(script, '#!/bin/sh\necho 2\n');
    expect(fs.readFileSync(script, 'utf8')).toBe('#!/bin/sh\necho 2\n');
    expect(fs.statSync(script).mode & 0o777).toBe(0o755);
    const fresh = path.join(root, 'new.txt');
    io.writeFileSync(fresh, 'x');
    expect(fs.readFileSync(fresh, 'utf8')).toBe('x');
    expect(fs.readdirSync(root).filter(name => name.startsWith('.flexcrew-'))).toEqual([]);
  });

  it('says a path that does not exist is not a real path (GNU readlink -f would accept it)', () => {
    const io = new RemoteIo(localShell);
    expect(() => io.realpathSync(path.join(root, 'nope.ts'))).toThrow(/ENOENT|no such/i);
    expect(io.realpathSync(path.join(root, 'src'))).toBe(path.join(root, 'src'));
  });
});
