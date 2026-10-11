import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setGlobalApprovalHandler } from '../../../src/services/agent/approval.js';
import type { ApprovalType } from '../../../src/types/core.js';
import type { ServerShell, ServerShellFactory, ServerShellResult } from '../../../src/services/server/serverShell.js';
import { NO_MACHINE, SUDO_NEEDS_PASSWORD } from '../../../src/services/server/serverShell.js';
import {
  ServerLogsTool, ServerOverviewTool, ServerPackagesTool, ServerProcessesTool, ServerReadFileTool, ServerServiceTool, ServerWriteFileTool,
} from '../../../src/tools/server/index.js';
import { getAgentTools } from '../../../src/agent/graph/builder.js';
import { ROLE_POLICIES, SERVER_ALLOWED, inferRoleFromMode } from '../../../src/agent/roles.js';
import { SERVER_TOOL_NAMES } from '../../../src/tools/server/serverToolNames.js';
import { applyServerEdits } from '../../../src/services/server/serverEdits.js';
import { homeFolderOf } from '../../../src/services/server/machineHome.js';
import { sessionModeForName, freshSessionName } from '../../../src/utils/sessionNames.js';
import { normalizeAgentMode } from '../../../src/utils/agentModes.js';
import { actModeMustAsk, canAlwaysAllow, effectivePermissionMode, permissionModeDecision, requiresExplicitDecision } from '../../../src/services/agent/approvalPolicy.js';
import { shouldAutoApprove } from '../../../src/services/agent/approvalChoice.js';
import { DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';

type Handler = (line: string, input?: string) => Partial<ServerShellResult> | undefined;

/** A fake machine: every line is recorded and answered by `handler` (exit 0, no output by default). */
function fakeMachine(handler: Handler = () => undefined) {
  const lines: string[] = [];
  const inputs: Array<string | undefined> = [];
  const shell: ServerShell = {
    machine: 'Web box',
    address: 'deploy@web.example.com',
    machineId: 'conn-0000000a',
    async run(line, options = {}) {
      lines.push(line);
      inputs.push(options.input);
      return { code: 0, stdout: '', stderr: '', ...handler(line, options.input) };
    },
  };
  const factory: ServerShellFactory = () => shell;
  return { shell, factory, lines, inputs };
}

let approvals: Array<{ type: ApprovalType; details: string }> = [];
let answer = true;
beforeEach(() => {
  approvals = [];
  answer = true;
  setGlobalApprovalHandler(async (type, details) => {
    approvals.push({ type, details });
    return [answer, answer ? 'approved' : 'denied by user', false];
  });
});
afterEach(() => setGlobalApprovalHandler(null));

describe('every server tool needs a machine', () => {
  it('says so in a chat that has none', async () => {
    const none: ServerShellFactory = () => null;
    expect(await new ServerOverviewTool(none).invoke({})).toBe(NO_MACHINE);
    expect(await new ServerServiceTool(none).invoke({ action: 'restart', service: 'nginx' })).toBe(NO_MACHINE);
    expect(approvals).toEqual([]);
  });
});

describe('reading tools', () => {
  it('summarizes the overview and marks it as content from the machine', async () => {
    const { factory } = fakeMachine(() => ({ stdout: '### kernel\nLinux 6.1 x86_64\n### init\nsystemd\n### packages\napt-get\n### failed\n' }));
    const result = await new ServerOverviewTool(factory).invoke({});
    expect(result).toContain('Overview (from Web box)');
    expect(result).toContain('Package manager: apt-get');
    expect(result).toContain('Failed services: none');
    expect(result).toMatch(/BEGIN UNTRUSTED|untrusted/i);
  });

  it('reads service logs with the checked values, masking secrets, without asking', async () => {
    const { factory, lines } = fakeMachine(() => ({ stdout: '2026-12-01 app[1]: connecting with password=hunter2\n' }));
    const result = await new ServerLogsTool(factory).invoke({ service: 'app.service', since: '1 hour ago', pattern: 'connect', lines: 10 });
    expect(lines[0]).toContain("journalctl -u 'app.service'");
    expect(lines[0]).toContain("--since '1 hour ago'");
    expect(result).toContain('password=[hidden]');
    expect(result).not.toContain('hunter2');
    expect(approvals).toEqual([]);
  });

  it('refuses unclear or unsafe log requests before reaching the machine', async () => {
    const { factory, lines } = fakeMachine();
    const tool = new ServerLogsTool(factory);
    expect(await tool.invoke({ service: 'a', file: '/var/log/x' })).toMatch(/either service or file/);
    expect(await tool.invoke({})).toMatch(/either service or file/);
    expect(await tool.invoke({ service: '-H evil' })).toMatch(/not a service name/);
    expect(await tool.invoke({ file: '/etc/shadow' })).toMatch(/holds secrets/);
    expect(await tool.invoke({ file: '/var/log/syslog', since: 'today' })).toMatch(/since works with a service/);
    expect(lines).toEqual([]);
  });

  it('says plainly when nothing matched, and when there is no systemd', async () => {
    expect(await new ServerLogsTool(fakeMachine(() => ({ code: 1 })).factory).invoke({ service: 'nginx', pattern: 'oom' })).toBe('No lines matching "oom".');
    expect(await new ServerLogsTool(fakeMachine(() => ({ code: 64, stderr: 'This machine has no journald (journalctl).' })).factory).invoke({ service: 'nginx' }))
      .toMatch(/no journald.*run_shell/);
  });

  it('masks passwords in process command lines', async () => {
    const { factory, lines } = fakeMachine(() => ({ stdout: 'PID USER %CPU\n12 app 50.0 /usr/bin/worker --db-password=s3cret\n' }));
    const result = await new ServerProcessesTool(factory).invoke({ sort: 'memory', filter: 'worker' });
    expect(lines[0]).toContain('--sort=-rss');
    expect(result).not.toContain('s3cret');
  });

  it('reads a file through its real path and refuses links to secrets', async () => {
    const link = fakeMachine(line => (line.includes('readlink') ? { stdout: '/etc/ssl/private/site.key\n' } : { stdout: 'KEY' }));
    expect(await new ServerReadFileTool(link.factory).invoke({ path: '/etc/nginx/site.pem' })).toMatch(/holds secrets/);
    expect(link.lines.some(line => line.includes('cat --'))).toBe(false);

    const { factory } = fakeMachine(line => (line.includes('readlink') ? { stdout: '/etc/nginx/sites-available/default\n' } : { stdout: 'server_name example.com;\nauth_basic_user_file pass=x;\n' }));
    const result = await new ServerReadFileTool(factory).invoke({ path: '/etc/nginx/sites-enabled/default' });
    expect(result).toContain('/etc/nginx/sites-enabled/default (a link to /etc/nginx/sites-available/default)');
    expect(result).toContain('server_name example.com;');
  });

  it('explains a sudo password prompt instead of failing silently', async () => {
    const { factory, lines } = fakeMachine(line => (line.startsWith('sudo -n') ? { code: 1, stderr: 'sudo: a password is required\n' } : undefined));
    expect(await new ServerReadFileTool(factory).invoke({ path: '/var/log/auth.log', sudo: true })).toBe(`[ERROR] ${SUDO_NEEDS_PASSWORD}`);
    expect(lines.every(line => line.startsWith('sudo -n sh -c '))).toBe(true);
  });
});

describe('services', () => {
  it('reads status without asking', async () => {
    const { factory } = fakeMachine(() => ({ stdout: 'active (running)\n### state\nactive\nenabled\n' }));
    expect(await new ServerServiceTool(factory).invoke({ action: 'status', service: 'nginx' })).toContain('active (running)');
    expect(approvals).toEqual([]);
  });

  it('asks before a restart, naming the machine and the exact command, and runs nothing when denied', async () => {
    answer = false;
    const { factory, lines } = fakeMachine();
    const result = await new ServerServiceTool(factory).invoke({ action: 'restart', service: 'nginx', sudo: true });
    expect(approvals).toHaveLength(1);
    expect(approvals[0]!.type).toBe('server_change');
    expect(approvals[0]!.details).toContain('Restart the service nginx on Web box (deploy@web.example.com)');
    expect(approvals[0]!.details).toContain("Runs: sudo -n sh -c ");
    expect(result).toMatch(/^\[DENIED BY USER\].*Nothing was changed on Web box/);
    expect(lines).toEqual([]);
  });

  it('runs an approved restart and reports the state and a failure', async () => {
    const ok = fakeMachine(() => ({ stdout: '### state\nactive\nenabled\n' }));
    expect(await new ServerServiceTool(ok.factory).invoke({ action: 'restart', service: 'nginx' })).toContain('Done: restart nginx on Web box.');
    const failed = fakeMachine(() => ({ code: 1, stdout: '### state\nfailed\n', stderr: 'Job for nginx.service failed.' }));
    const result = await new ServerServiceTool(failed.factory).invoke({ action: 'restart', service: 'nginx' });
    expect(result).toContain('[ERROR] Job for nginx.service failed.');
    expect(result).toContain('failed');
  });
});

describe('packages', () => {
  const apt = (extra: Handler = () => undefined) => fakeMachine((line, input) => (line.startsWith('for m in') ? { stdout: 'apt-get\n' } : extra(line, input)));

  it('searches without asking and installs only after approval', async () => {
    const { factory, lines } = apt(() => ({ stdout: 'nginx - small, powerful web server\n' }));
    const tool = new ServerPackagesTool(factory);
    expect(await tool.invoke({ action: 'search', term: 'nginx' })).toContain('small, powerful');
    expect(approvals).toEqual([]);
    expect(await tool.invoke({ action: 'install', packages: ['nginx', 'certbot'], sudo: true })).toContain('Done: install with apt-get on Web box.');
    expect(approvals[0]!.details).toContain('Install nginx, certbot with apt-get on Web box');
    expect(lines.at(-1)).toMatch(/^sudo -n sh -c .*apt-get install -y -q .*nginx.*certbot/);
  });

  it('refuses bad names, a missing term and unsafe single upgrades', async () => {
    const tool = new ServerPackagesTool(apt().factory);
    expect(await tool.invoke({ action: 'install', packages: ['-o', 'x'] })).toMatch(/not a package name/);
    expect(await tool.invoke({ action: 'install' })).toMatch(/at least one/);
    expect(await tool.invoke({ action: 'search' })).toMatch(/needs a term/);
    const pacman = fakeMachine(line => (line.startsWith('for m in') ? { stdout: 'pacman\n' } : undefined));
    expect(await new ServerPackagesTool(pacman.factory).invoke({ action: 'upgrade', packages: ['nginx'] })).toMatch(/cannot upgrade single packages/);
    expect(approvals).toEqual([]);
  });

  it('says when no package manager is there', async () => {
    const none = fakeMachine(line => (line.startsWith('for m in') ? { code: 1 } : undefined));
    expect(await new ServerPackagesTool(none.factory).invoke({ action: 'installed' })).toMatch(/No supported package manager/);
  });
});

// The write tool runs its real command lines through this computer's POSIX shell (Git Bash on Windows).
const hasSh = spawnSync('sh', ['-c', 'command -v mktemp'], { encoding: 'utf8' }).status === 0;

/** A machine that is this computer's shell, so the file lines really run. */
function localMachine(home?: string): { factory: ServerShellFactory; lines: string[] } {
  const lines: string[] = [];
  const shell: ServerShell = {
    machine: 'Local box',
    address: 'me@local',
    machineId: 'conn-0000000c',
    ...(home ? { home } : {}),
    async run(line, options = {}) {
      lines.push(line);
      const result = spawnSync('sh', ['-c', line], { input: options.input, encoding: 'utf8' });
      return { code: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
    },
  };
  return { factory: () => shell, lines };
}

/** The path the POSIX shell uses for a folder of this computer (`C:\x` is `/c/x` in Git Bash). */
const posixPath = (file: string) => file.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, drive: string) => `/${drive.toLowerCase()}`);

describe.skipIf(!hasSh)('server_write_file in a real shell', () => {
  // `local` is where this test reads the files; `dir` is the same folder as the "machine" sees it.
  let local: string;
  let dir: string;
  beforeEach(() => {
    local = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'server-write-')));
    dir = posixPath(local);
  });
  afterEach(() => fs.rmSync(local, { recursive: true, force: true }));
  const at = (name: string) => path.join(local, name);

  const tool = () => {
    const machine = localMachine(`${dir}/home`);
    const write = new ServerWriteFileTool(machine.factory);
    write.now = () => new Date('2026-12-02T10:00:00Z');
    return { write, lines: machine.lines };
  };

  it('applies edits to the real file, keeps the hidden secret and a backup, and shows the real diff only to the user', async () => {
    const file = `${dir}/app.env`;
    fs.writeFileSync(at('app.env'), 'PORT=3000\nDB_PASSWORD=hunter2\n');
    const { write } = tool();
    const result = await write.invoke({ path: file, edits: [{ find: 'PORT=3000', replace: 'PORT=8080' }] });
    expect(fs.readFileSync(at('app.env'), 'utf8')).toBe('PORT=8080\nDB_PASSWORD=hunter2\n');
    const kept = fs.readdirSync(path.join(local, 'home', '.flexcrew-backups'));
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatch(/app\.env\.20261202-100000$/);
    expect(fs.readFileSync(path.join(local, 'home', '.flexcrew-backups', kept[0]!), 'utf8')).toBe('PORT=3000\nDB_PASSWORD=hunter2\n');
    expect(approvals[0]!.type).toBe('server_change');
    expect(approvals[0]!.details).toContain(`Change the file ${file} on Local box`);
    expect(approvals[0]!.details).toContain('-PORT=3000');
    expect(approvals[0]!.details).toContain('+PORT=8080');
    expect(result).toContain('The previous version is kept at');
    expect(result).not.toContain('hunter2');
  });

  it('creates a new file from content, with no backup', async () => {
    const { write } = tool();
    const result = await write.invoke({ path: `${dir}/new.conf`, content: 'listen 80;\n' });
    expect(fs.readFileSync(at('new.conf'), 'utf8')).toBe('listen 80;\n');
    expect(approvals[0]!.details).toContain(`Create the file ${dir}/new.conf`);
    expect(result).not.toContain('kept at');
  });

  it('never writes masked values back, and writes nothing when denied', async () => {
    const file = `${dir}/app.env`;
    fs.writeFileSync(at('app.env'), 'DB_PASSWORD=hunter2\n');
    const { write } = tool();
    expect(await write.invoke({ path: file, content: 'DB_PASSWORD=[hidden]\nNEW=1\n' })).toMatch(/Use edits/);
    expect(await write.invoke({ path: file, edits: [{ find: 'DB_PASSWORD=[hidden]', replace: 'X' }] })).toMatch(/\[hidden\] value, which is not the real text/);
    expect(approvals).toEqual([]);
    answer = false;
    expect(await write.invoke({ path: file, edits: [{ find: 'DB_PASSWORD=hunter2', replace: 'DB_PASSWORD=other' }] })).toMatch(/DENIED BY USER/);
    expect(fs.readFileSync(at('app.env'), 'utf8')).toBe('DB_PASSWORD=hunter2\n');
    expect(fs.readdirSync(local)).toEqual(['app.env']);
  });

  it('says when nothing would change and refuses protected files', async () => {
    const file = `${dir}/same.conf`;
    fs.writeFileSync(at('same.conf'), 'a\n');
    const { write, lines } = tool();
    expect(await write.invoke({ path: file, content: 'a\n' })).toMatch(/No change/);
    const before = lines.length;
    expect(await write.invoke({ path: '/etc/sudoers', content: 'x' })).toMatch(/visudo/);
    expect(await write.invoke({ path: '/home/me/.ssh/id_rsa', content: 'x' })).toMatch(/visudo|log in/);
    expect(lines.length).toBe(before);
    expect(approvals).toEqual([]);
  });
});

describe('edits against the real text', () => {
  it('applies each edit once, in order, and explains a miss', () => {
    expect(applyServerEdits('a b c', [{ find: 'a', replace: 'x' }, { find: 'x b', replace: 'y' }])).toBe('y c');
    expect(() => applyServerEdits('a a', [{ find: 'a', replace: 'b' }])).toThrow(/more than once/);
    expect(() => applyServerEdits('a', [{ find: 'z', replace: 'b' }])).toThrow(/not in the file/);
    expect(() => applyServerEdits('a', [{ find: 'a', replace: 'KEY=[hidden]' }])).toThrow(/replacement contains a \[hidden\]/);
    expect(() => applyServerEdits('a', [])).toThrow(/at least one/);
  });
});

describe('the Server agent', () => {
  it('is its own mode, role and chat namespace', () => {
    expect(normalizeAgentMode('server')).toBe('server');
    expect(inferRoleFromMode('server')).toBe('server');
    expect(sessionModeForName(freshSessionName('server'))).toBe('server');
  });

  const remote = { connection: { id: 'conn-0000000a', kind: 'ssh', name: 'Web box', host: 'web' }, folder: '/home/deploy' };

  it('without a machine has no shell or memory, so nothing can run on this computer', () => {
    const tools = getAgentTools({ role: 'server', agentMode: 'server', config: { allowedTools: ROLE_POLICIES.server.allowedTools }, extraTools: [], mcpTools: [] } as any).map(tool => tool.name);
    for (const name of ['run_shell', 'read_project_memory', 'write_project_memory', 'web_search']) expect(tools, name).not.toContain(name);
    expect(tools).toContain('server_overview');
  });

  it('gets only its own tools: nothing on this computer, no MCP, plugins or helpers', () => {
    const tools = getAgentTools({
      role: 'server', agentMode: 'server', config: { allowedTools: ROLE_POLICIES.server.allowedTools, remote },
      extraTools: [{ name: 'injected' }], mcpTools: [{ name: 'injected_mcp' }],
    } as any).map(tool => tool.name).sort();
    for (const name of SERVER_TOOL_NAMES) expect(tools).toContain(name);
    expect(tools).toContain('run_shell');
    for (const name of ['read_file', 'write_file', 'edit_file', 'delete_path', 'git_commit', 'spawn_subagent', 'injected', 'injected_mcp', 'mcp_call', 'web_browser', 'app_control']) {
      expect(tools, name).not.toContain(name);
    }
    expect(tools.every(name => SERVER_ALLOWED.includes(name))).toBe(true);
  });

  it('is the only agent with the server tools', () => {
    const coding = getAgentTools({ role: 'coding', agentMode: 'build', config: {}, extraTools: [], mcpTools: [] } as any).map(tool => tool.name);
    for (const name of SERVER_TOOL_NAMES) expect(coding).not.toContain(name);
  });

  it('asks a person for every server change, in every permission mode', () => {
    expect(requiresExplicitDecision('server_change')).toBe(true);
    expect(canAlwaysAllow('server_change')).toBe(false);
    expect(actModeMustAsk('server_change')).toBe(true);
    for (const mode of ['ask', 'accept-edits', 'auto', 'act'] as const) expect(permissionModeDecision(mode, 'server_change')).toBe('ask');
  });
});

describe('the home folder on a machine', () => {
  const shell = (answer: Partial<ServerShellResult>): ServerShell => ({ machine: 'Web box', address: 'web', machineId: 'conn-0000000a', run: async () => ({ code: 0, stdout: '', stderr: '', ...answer }) });

  it('is read on the machine, and refused when it is not a clean folder or is the root', async () => {
    expect(await homeFolderOf(shell({ stdout: '/home/deploy\n' }))).toBe('/home/deploy');
    await expect(homeFolderOf(shell({ stdout: '/\n' }))).rejects.toThrow(/home folder of this user on Web box is \//);
    await expect(homeFolderOf(shell({ stdout: 'home\n' }))).rejects.toThrow(/did not say where/);
    await expect(homeFolderOf(shell({ code: 255, stderr: 'ssh: connect to host web port 22: Connection refused' }))).rejects.toThrow(/could not be reached/);
  });
});

describe('permission modes in a Server chat', () => {
  it('count as Ask, except Plan, which blocks commands and server changes', () => {
    for (const mode of ['act', 'auto', 'accept-edits', 'ask'] as const) expect(effectivePermissionMode('server', mode)).toBe('ask');
    expect(effectivePermissionMode('server', 'plan')).toBe('plan');
    expect(effectivePermissionMode('coding', 'act')).toBe('act');
    expect(permissionModeDecision('plan', 'server_change')).toBe('block');
    expect(permissionModeDecision(effectivePermissionMode('server', 'act'), 'shell')).toBe('ask');
  });

  it('never approve by a flag, also for a Server helper', () => {
    const config = { ...DEFAULT_AGENT_CONFIG, role: 'server' as const, autoApproveShell: true, isSubagent: true };
    expect(shouldAutoApprove('shell', config, { autoApproveShell: true, autoApproveEdits: true } as any)).toBe(false);
  });
});

describe('links on the machine', () => {
  /** A machine where `readlink -f` maps paths as given, and everything else answers `answer`. */
  /** The line as the machine's shell runs it, with a `sudo -n sh -c '…'` wrapper taken off. */
  const unwrap = (line: string) => (line.startsWith('sudo -n sh -c ') ? line.slice(15, -1).split(String.raw`'\''`).join("'") : line);
  const linked = (links: Record<string, string>, answer: Handler = () => undefined) => fakeMachine((raw, input) => {
    const line = unwrap(raw);
    const asked = /readlink -f -- '([^']+)'/.exec(line)?.[1];
    if (asked !== undefined) return asked in links ? { stdout: `${links[asked]}\n` } : { code: 1 };
    return answer(line, input);
  });

  it('never lets server_logs or a watch reach a secret through a link', async () => {
    const machine = linked({ '/home/u/app.log': '/etc/shadow', '/proc/self/root/etc/x': '/etc/x' });
    expect(await new ServerLogsTool(machine.factory).invoke({ file: '/home/u/app.log', sudo: true })).toMatch(/holds secrets/);
    expect(await new ServerLogsTool(machine.factory).invoke({ file: '/proc/self/root/etc/shadow' })).toMatch(/holds secrets/);
    expect(machine.lines.some(line => line.includes('tail'))).toBe(false);
  });

  it('places a new file by the real path of its folder, and refuses a linked protected folder', async () => {
    const sneaky = linked({ '/home/u/sd': '/etc/sudoers.d' });
    expect(await new ServerWriteFileTool(sneaky.factory).invoke({ path: '/home/u/sd/x', content: 'u ALL=(ALL) NOPASSWD: ALL\n', sudo: true })).toMatch(/visudo/);
    expect(approvals).toEqual([]);

    const plain = linked({ '/home/u/conf': '/srv/conf' }, line => (line.includes("echo file") ? { stdout: 'none\n' } : undefined));
    await new ServerWriteFileTool(plain.factory).invoke({ path: '/home/u/conf/new.conf', content: 'x\n' });
    expect(approvals[0]!.details).toContain('Create the file /srv/conf/new.conf (you asked for /home/u/conf/new.conf, which leads there)');
    const missing = linked({});
    expect(await new ServerWriteFileTool(missing.factory).invoke({ path: '/nope/x.conf', content: 'x' })).toMatch(/folder does not exist/);
  });
});
