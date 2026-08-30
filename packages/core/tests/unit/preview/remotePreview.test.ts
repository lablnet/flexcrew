import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';
import { setParentAgentContext } from '../../../src/agent/parentContext.js';
import { setGlobalApprovalHandler } from '../../../src/services/agent/approval.js';
import { normalizeConnection } from '../../../src/services/remote/connection.js';
import { RemoteIo, spawnSyncRemote } from '../../../src/services/remote/remoteIo.js';
import { createRemotePreviewTarget, remoteListeningProbe } from '../../../src/services/preview/adapters/remotePreviewHost.js';
import { closeDevServersForOwner, devServersOf } from '../../../src/services/preview/runtime.js';
import { CoreTool } from '../../../src/tools/base.js';
import { PreviewStartTool, PreviewStopTool } from '../../../src/tools/preview/previewTools.js';
import { Workspace } from '../../../src/workspace/Workspace.js';

const posix = process.platform !== 'win32';
const connection = normalizeConnection({ kind: 'ssh', name: 'Fake box', host: 'fake.example.com', user: 'me' }, () => 'conn-00000001');

/**
 * A fake `ssh` first on PATH: it drops the options, then runs the remote command with a local shell.
 * For the port-forward process (`-N`) it just stays alive: the "machine" is this computer, so the
 * forwarded port is already the server's port. The real argument lists and quoting are exercised.
 */
let shimDir: string;
let root: string;
let originalPath: string | undefined;
let approvals: string[];

beforeEach(() => {
  originalPath = process.env.PATH;
  shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-ssh-preview-'));
  fs.writeFileSync(path.join(shimDir, 'ssh'), '#!/bin/sh\ntunnel=0\nwhile [ "$1" != "--" ]; do [ "$1" = "-N" ] && tunnel=1; shift; done\nshift\nshift\n[ "$tunnel" = 1 ] && exec sleep 600\nexec sh -c "$1"\n', { mode: 0o755 });
  process.env.PATH = `${shimDir}:${originalPath}`;
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'remote-preview-')));
  fs.mkdirSync(path.join(root, '.flexcrew'));
  approvals = [];
  setGlobalApprovalHandler(async (_type, details) => { approvals.push(details); return [true, '', false]; });
});
afterEach(() => {
  closeDevServersForOwner('default');
  setGlobalApprovalHandler(null);
  setParentAgentContext(null);
  process.env.PATH = originalPath;
  fs.rmSync(shimDir, { recursive: true, force: true });
  fs.rmSync(root, { recursive: true, force: true });
});

const freePort = () => new Promise<number>(resolve => {
  const server = net.createServer();
  server.listen(0, '127.0.0.1', () => { const { port } = server.address() as net.AddressInfo; server.close(() => resolve(port)); });
});
const get = (port: number) => new Promise<string>((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: '/' }, response => { let body = ''; response.on('data', chunk => { body += chunk; }); response.on('end', () => resolve(body)); }).on('error', reject);
});
const listens = (port: number) => new Promise<boolean>(resolve => {
  const socket = net.connect({ host: '127.0.0.1', port });
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => resolve(false));
});

function remoteChat() {
  const config = { ...DEFAULT_AGENT_CONFIG, projectRoot: '/local/data', remote: { connection, folder: root } };
  const workspace = new Workspace(root, true, undefined, [], new RemoteIo(spawnSyncRemote(connection)));
  CoreTool.setWorkspace(workspace);
  setParentAgentContext({ agent: { config, workspace, sessionName: 'default' } as never, role: 'coding', agentMode: 'build' });
}

describe.runIf(posix)('a dev server for a chat on a remote machine', () => {
  it('reads launch.json from the machine, shows where it runs, starts it there and stops it', async () => {
    const port = await freePort();
    fs.writeFileSync(path.join(root, '.flexcrew', 'launch.json'), JSON.stringify({ configurations: [{
      name: 'web', command: 'node', args: ['-e', "require('http').createServer((q,r)=>r.end('hello from '+process.cwd())).listen(+process.env.PORT,'127.0.0.1')"], port, url: `http://localhost:${port}`,
    }] }));
    remoteChat();
    expect(String(await new PreviewStartTool().invoke({} as never))).toContain('- web: node -e');
    const started = String(await new PreviewStartTool().invoke({ name: 'web' } as never));
    expect(started).toContain(`"web" is running at http://localhost:${port}`);
    // The approval said it runs on the machine, with the exact command and the forwarded port.
    expect(approvals[0]).toContain('Runs on: Fake box (not this computer)');
    expect(approvals[0]).toContain(`forwarded to localhost:${port}`);
    expect(approvals[0]).toContain('Command: ');
    // The page answers, from the remote folder.
    expect(await get(port)).toBe(`hello from ${root}`);
    expect(devServersOf('default')).toHaveLength(1);
    expect(String(await new PreviewStopTool().invoke({ name: 'web' } as never))).toContain('Stopped');
    await new Promise(resolve => setTimeout(resolve, 400));
    expect(await listens(port)).toBe(false);
  });

  it('refuses a port that is already in use and says how the folder rules apply there', async () => {
    const port = await freePort();
    const blocker = net.createServer();
    await new Promise<void>(resolve => blocker.listen(port, '127.0.0.1', resolve));
    fs.writeFileSync(path.join(root, '.flexcrew', 'launch.json'), JSON.stringify({ configurations: [
      { name: 'busy', command: 'node', args: ['-e', '0'], port },
      { name: 'outside', command: 'node', args: ['-e', '0'], port: 'auto', cwd: 'escape' },
    ] }));
    fs.symlinkSync(os.tmpdir(), path.join(root, 'escape'));
    remoteChat();
    expect(String(await new PreviewStartTool().invoke({ name: 'busy' } as never))).toMatch(/\[ERROR\] Port \d+ is already in use/);
    expect(String(await new PreviewStartTool().invoke({ name: 'outside' } as never))).toContain('outside the project');
    blocker.close();
  });

  it('builds a probe that only ever contains a validated port', () => {
    expect(remoteListeningProbe(3000)).toContain('127.0.0.1 3000');
    expect(() => remoteListeningProbe(0)).toThrow();
    expect(() => remoteListeningProbe(Number('3000; rm -rf /'))).toThrow();
  });
});

describe.runIf(posix)('the port forward of a remote preview', () => {
  it('ends with its server: nothing is left running when the server exits on its own', async () => {
    const pidFile = path.join(shimDir, 'tunnel.pid');
    fs.writeFileSync(path.join(shimDir, 'ssh'), `#!/bin/sh\ntunnel=0\nwhile [ "$1" != "--" ]; do [ "$1" = "-N" ] && tunnel=1; shift; done\nshift\nshift\n[ "$tunnel" = 1 ] && { echo $$ > ${pidFile}; exec sleep 600; }\nexec sh -c "$1"\n`, { mode: 0o755 });
    const target = createRemotePreviewTarget(connection);
    const process = await target.launcher.start({ command: 'sleep 1.5', cwd: root, env: { PORT: '45123' } });
    const alive = (pid: number) => { try { globalThis.process.kill(pid, 0); return true; } catch { return false; } };
    for (let waited = 0; waited < 3000 && !fs.existsSync(pidFile); waited += 50) await new Promise(resolve => setTimeout(resolve, 50));
    const tunnelPid = Number(fs.readFileSync(pidFile, 'utf8'));
    expect(alive(tunnelPid)).toBe(true);
    // The server ends by itself; the forward must not outlive it.
    for (let waited = 0; waited < 4000 && process.hasExited() === false; waited += 50) await new Promise(resolve => setTimeout(resolve, 50));
    for (let waited = 0; waited < 3000 && alive(tunnelPid); waited += 50) await new Promise(resolve => setTimeout(resolve, 50));
    expect(process.hasExited()).toBe(true);
    expect(alive(tunnelPid)).toBe(false);
  });
});

