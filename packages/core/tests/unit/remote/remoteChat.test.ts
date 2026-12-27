import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';
import { executeCommand, resolveExecutionTier } from '../../../src/execution/executionRouter.js';
import { normalizeConnection } from '../../../src/services/remote/connection.js';
import { RemoteIo, spawnSyncRemote } from '../../../src/services/remote/remoteIo.js';
import { testConnection } from '../../../src/services/remote/remoteExec.js';
import { Workspace } from '../../../src/workspace/Workspace.js';
import { CoreTool } from '../../../src/tools/base.js';
import { setParentAgentContext } from '../../../src/agent/parentContext.js';
import { GitStatusTool } from '../../../src/tools/git/gitStatus.js';
import { TextSearchTool } from '../../../src/tools/search/textSearch.js';
import { FileInfoTool } from '../../../src/tools/filesystem/fileInfo.js';
import { spawnSync } from 'node:child_process';

/**
 * A fake `ssh` first on PATH: it drops the options, then runs the remote command with a local
 * shell, so the real argument lists, quoting and spawning are exercised without a server.
 */
let shimDir: string;
let root: string;
let originalPath: string | undefined;
const connection = normalizeConnection({ kind: 'ssh', name: 'Fake', host: 'fake.example.com', user: 'me' }, () => 'conn-00000001');

beforeEach(() => {
  originalPath = process.env.PATH;
  shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-ssh-'));
  fs.writeFileSync(path.join(shimDir, 'ssh'), '#!/bin/sh\nwhile [ "$1" != "--" ]; do shift; done\nshift\nshift\nexec sh -c "$1"\n', { mode: 0o755 });
  process.env.PATH = `${shimDir}:${originalPath}`;
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'remote-chat-')));
  fs.writeFileSync(path.join(root, 'a.txt'), 'find the needle here\n');
  spawnSync('git', ['init', '-q'], { cwd: root });
});
afterEach(() => {
  process.env.PATH = originalPath;
  setParentAgentContext(null);
  fs.rmSync(shimDir, { recursive: true, force: true });
  fs.rmSync(root, { recursive: true, force: true });
});

const config = () => ({ ...DEFAULT_AGENT_CONFIG, projectRoot: '/local/data/folder', remote: { connection, folder: root } });

// The fake `ssh` is a POSIX shell script that runs the command with `sh -c`, so these need a POSIX shell.
describe.runIf(process.platform !== 'win32')('a chat on a remote machine', () => {
  it('always runs commands on the machine, in its folder, and reports the tier', async () => {
    expect(resolveExecutionTier({ ...config(), executionTier: 'vm' })).toBe('ssh');
    const result = await executeCommand('pwd && echo out && echo err >&2; exit 3', root, config(), 10);
    expect(result).toMatchObject({ exitCode: 3, tier: 'ssh' });
    expect(result.stdout).toContain(root);
    expect(result.stdout).toContain('out');
    expect(result.stderr).toContain('err');
  });

  it('still applies the command policy, and stops a command that runs too long', async () => {
    const blocked = await executeCommand('rm -rf /', root, config(), 10);
    expect(blocked.tier).toBe('blocked');
    const slow = await executeCommand('sleep 5', root, config(), 1);
    expect(slow).toMatchObject({ exitCode: 124, tier: 'ssh' });
    expect(slow.stderr).toContain('[REMOTE]');
  });

  it('works on files through the workspace, git through the machine, and says what is not available', async () => {
    const workspace = new Workspace(root, true, undefined, [], new RemoteIo(spawnSyncRemote(connection)));
    CoreTool.setWorkspace(workspace);
    setParentAgentContext({ agent: { config: config(), workspace } as never, role: 'coding', agentMode: 'build' });
    expect(workspace.readFile('a.txt')).toContain('needle');
    expect(await new TextSearchTool().invoke({ query: 'needle' } as never)).toContain('a.txt:1: find the needle here');
    expect(String(await new GitStatusTool().invoke({} as never))).toMatch(/a\.txt|untracked|No commits/i);
    expect(String(await new FileInfoTool().invoke({ path: 'a.txt' } as never))).toMatch(/^a\.txt \| file \| 21 bytes \| modified: \d{4}-/);
  });

  it('creates, moves, inspects and deletes paths on the machine, asking first, and detects the project type', async () => {
    const workspace = new Workspace(root, true, undefined, [], new RemoteIo(spawnSyncRemote(connection)));
    CoreTool.setWorkspace(workspace);
    setParentAgentContext({ agent: { config: config(), workspace } as never, role: 'coding', agentMode: 'build' });
    // Approvals are asked through the shared handler; allow them here.
    const { setGlobalApprovalHandler } = await import('../../../src/services/agent/approval.js');
    setGlobalApprovalHandler(async () => [true, '', false]);
    const { CreateDirectoryTool } = await import('../../../src/tools/filesystem/createDirectory.js');
    const { MovePathTool } = await import('../../../src/tools/filesystem/movePath.js');
    const { DeletePathTool } = await import('../../../src/tools/filesystem/deletePath.js');
    const { DetectProjectTypeTool } = await import('../../../src/tools/system/detectProjectType.js');

    expect(String(await new CreateDirectoryTool().invoke({ path: 'pkg/sub' } as never))).toContain('[OK] Created directory: pkg/sub');
    expect(fs.statSync(path.join(root, 'pkg', 'sub')).isDirectory()).toBe(true);
    expect(String(await new FileInfoTool().invoke({ path: 'pkg' } as never))).toMatch(/^pkg \| dir \|/);
    expect(String(await new FileInfoTool().invoke({ path: 'missing' } as never))).toContain('[ERROR] Not found');

    expect(String(await new MovePathTool().invoke({ src: 'a.txt', dst: 'pkg/sub/b.txt' } as never))).toContain('[OK] Moved a.txt -> pkg/sub/b.txt');
    expect(fs.existsSync(path.join(root, 'a.txt'))).toBe(false);
    expect(fs.readFileSync(path.join(root, 'pkg', 'sub', 'b.txt'), 'utf8')).toContain('needle');

    // A directory needs recursive=true; a file goes without.
    expect(String(await new DeletePathTool().invoke({ path: 'pkg' } as never))).toContain('[ERROR] Delete failed');
    expect(fs.existsSync(path.join(root, 'pkg'))).toBe(true);
    expect(String(await new DeletePathTool().invoke({ path: 'pkg', recursive: true } as never))).toContain('[OK] Deleted: pkg');
    expect(fs.existsSync(path.join(root, 'pkg'))).toBe(false);

    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    expect(String(await new DetectProjectTypeTool().invoke({} as never))).toContain('Node.js');
  });

  it('tests a connection with the real command line, and says why a failure happened', async () => {
    expect(await testConnection(connection)).toEqual({ ok: true });
    fs.writeFileSync(path.join(shimDir, 'ssh'), '#!/bin/sh\necho "me@fake: Permission denied (publickey)." >&2\nexit 255\n', { mode: 0o755 });
    const failed = await testConnection(connection);
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.reason).toMatch(/Permission denied.*ssh-add/s);
  });
});
