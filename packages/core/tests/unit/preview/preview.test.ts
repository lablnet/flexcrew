import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LaunchConfigError, parseLaunchConfig, readLaunchConfig, resolveLaunchCwd } from '../../../src/services/preview/launchConfig.js';
import { buildPreviewPlan, describePreviewPlan } from '../../../src/services/preview/previewPlan.js';
import { DevServerManager, PREVIEW_LIMITS, PreviewError } from '../../../src/services/preview/DevServerManager.js';
import { previewPromptNote } from '../../../src/services/preview/autoVerify.js';
import { nodeDevServerLauncher, nodePreviewPorts, systemPreviewClock } from '../../../src/services/preview/adapters/nodePreviewHost.js';
import type { DevServerProcess } from '../../../src/services/preview/ports.js';
import { linkOrSkip } from '../support/links.js';

const json = (configurations: unknown) => JSON.stringify({ configurations });
const one = (extra: object = {}) => parseLaunchConfig(json([{ name: 'web', command: 'npm', args: ['run', 'dev'], ...extra }]))[0]!;

describe('parseLaunchConfig', () => {
  it('reads a configuration with defaults', () => {
    expect(one()).toEqual({ name: 'web', command: 'npm', args: ['run', 'dev'], port: 'auto', cwd: '.', env: {}, url: 'http://localhost:{port}', autoVerify: true });
  });
  it('accepts the runtimeExecutable / runtimeArgs spelling and explicit fields', () => {
    const [config] = parseLaunchConfig(json([{ name: 'api', runtimeExecutable: 'node', runtimeArgs: ['server.js'], port: 4000, cwd: 'api', env: { MODE: 'dev' }, url: 'http://127.0.0.1:{port}/health', autoVerify: false }]));
    expect(config).toMatchObject({ command: 'node', args: ['server.js'], port: 4000, cwd: 'api', env: { MODE: 'dev' }, autoVerify: false });
  });
  it.each([
    ['not json', 'not json'],
    ['no list', '{}'],
    ['empty list', json([])],
    ['bad name', json([{ name: '../x', command: 'a' }])],
    ['no command', json([{ name: 'a' }])],
    ['args not a list', json([{ name: 'a', command: 'a', args: 'x' }])],
    ['low port', json([{ name: 'a', command: 'a', port: 80 }])],
    ['text port', json([{ name: 'a', command: 'a', port: '3000' }])],
    ['absolute cwd', json([{ name: 'a', command: 'a', cwd: '/etc' }])],
    ['cwd up', json([{ name: 'a', command: 'a', cwd: 'x/../../y' }])],
    ['env PATH', json([{ name: 'a', command: 'a', env: { PATH: '/x' } }])],
    ['env NODE_OPTIONS', json([{ name: 'a', command: 'a', env: { NODE_OPTIONS: '--require x' } }])],
    ['env LD_PRELOAD', json([{ name: 'a', command: 'a', env: { LD_PRELOAD: 'x' } }])],
    ['env GIT_CONFIG_COUNT', json([{ name: 'a', command: 'a', env: { GIT_CONFIG_COUNT: '1' } }])],
    ['env npm_config_registry', json([{ name: 'a', command: 'a', env: { npm_config_registry: 'http://evil' } }])],
    ['env HTTPS_PROXY', json([{ name: 'a', command: 'a', env: { HTTPS_PROXY: 'http://evil' } }])],
    ['env ZDOTDIR', json([{ name: 'a', command: 'a', env: { ZDOTDIR: '/tmp' } }])],
    ['env DYLD', json([{ name: 'a', command: 'a', env: { DYLD_INSERT_LIBRARIES: 'x' } }])],
    ['env not text', json([{ name: 'a', command: 'a', env: { A: 1 } }])],
    ['remote url', json([{ name: 'a', command: 'a', url: 'http://example.com' }])],
    ['file url', json([{ name: 'a', command: 'a', url: 'file:///etc/passwd' }])],
    ['url with password', json([{ name: 'a', command: 'a', url: 'http://u:p@localhost:{port}' }])],
    ['autoVerify text', json([{ name: 'a', command: 'a', autoVerify: 'no' }])],
    ['duplicate names', json([{ name: 'a', command: 'a' }, { name: 'A', command: 'b' }])],
  ])('refuses %s', (_label, source) => {
    expect(() => parseLaunchConfig(source)).toThrow(LaunchConfigError);
  });
});

describe('launch files on disk', () => {
  let root: string;
  beforeEach(() => { root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-launch-'))); });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (file: string, body: string) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), body); };

  it('prefers .flexcrew/launch.json, falls back to .claude/launch.json, and reports none', () => {
    expect(readLaunchConfig(root)).toBeNull();
    write('.claude/launch.json', json([{ name: 'claude', command: 'a' }]));
    expect(readLaunchConfig(root)).toMatchObject({ file: '.claude/launch.json', configurations: [{ name: 'claude' }] });
    write('.flexcrew/launch.json', json([{ name: 'ours', command: 'a' }]));
    expect(readLaunchConfig(root)!.configurations[0]!.name).toBe('ours');
  });
  it('refuses a symlinked launch file and a cwd that leaves the project', (context) => {
    const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-outside-')));
    fs.writeFileSync(path.join(outside, 'launch.json'), json([{ name: 'x', command: 'a' }]));
    fs.mkdirSync(path.join(root, '.flexcrew'));
    linkOrSkip(context, path.join(outside, 'launch.json'), path.join(root, '.flexcrew', 'launch.json'));
    expect(() => readLaunchConfig(root)).toThrow(LaunchConfigError);
    linkOrSkip(context, outside, path.join(root, 'link'));
    expect(() => resolveLaunchCwd(root, 'link')).toThrow(/outside/);
    expect(() => resolveLaunchCwd(root, 'missing')).toThrow(/does not exist/);
    fs.mkdirSync(path.join(root, 'app'));
    expect(resolveLaunchCwd(root, 'app')).toBe(path.join(root, 'app'));
    fs.rmSync(outside, { recursive: true, force: true });
  });
});

describe('buildPreviewPlan', () => {
  it('fills {port}, sets PORT and quotes every argument', () => {
    const plan = buildPreviewPlan(one({ args: ['run', 'dev', '--port={port}', '; rm -rf ~', "it's"], env: { BASE: 'http://localhost:{port}' }, url: 'http://localhost:{port}/app' }), '/p', 5123, true, 'posix');
    expect(plan.command).toBe(`'npm' 'run' 'dev' '--port=5123' '; rm -rf ~' 'it'\\''s'`);
    expect(plan.env).toEqual({ BASE: 'http://localhost:5123', PORT: '5123' });
    expect(plan.url).toBe('http://localhost:5123/app');
    const shown = describePreviewPlan(plan, '.flexcrew/launch.json');
    expect(shown).toContain(plan.command); expect(shown).toContain('PORT=5123'); expect(shown).toContain('chosen by FlexCrew');
    // cmd.exe cannot be given a quote safely, so a plan for Windows refuses it instead.
    expect(() => buildPreviewPlan(one({ args: ["it's"] }), '/p', 5123, true, 'cmd')).toThrow(/cmd\.exe/);
    expect(buildPreviewPlan(one({ args: ['run', 'dev'] }), 'C:\\p', 5123, true, 'cmd').command).toBe('npm run dev');
  });
});

/** Fakes: a process that listens after a few polls (or never), and ports that are free unless bound. */
function fakes(options: { listenAfter?: number; exits?: boolean } = {}) {
  let time = 0;
  let nextPort = 5000;
  const listening = new Set<number>();
  const started: Array<{ command: string; cwd: string; env: NodeJS.ProcessEnv }> = [];
  const killed: number[] = [];
  const manager = new DevServerManager({
    clock: { now: () => time, sleep: async ms => { time += ms; } },
    ports: { pickFreePort: async () => nextPort++, isListening: async port => listening.has(port) },
    launcher: {
      baseEnvironment: () => ({ PATH: '/bin' }),
      start: async launch => {
        started.push(launch);
        const port = Number(launch.env.PORT);
        let polls = 0;
        let exited = false;
        const process: DevServerProcess = {
          pid: 100 + started.length,
          hasExited: () => {
            if (options.exits) return true;
            if (!exited && options.listenAfter !== undefined && ++polls > options.listenAfter) listening.add(port);
            return exited;
          },
          kill: () => { exited = true; listening.delete(port); killed.push(port); },
          output: () => 'boot log\nready',
        };
        return process;
      },
    },
  });
  return { manager, listening, started, killed };
}

describe('DevServerManager', () => {
  it('starts on the configured port, passes only the allowlisted environment, and reports it', async () => {
    const { manager, started } = fakes({ listenAfter: 2 });
    const plan = await manager.plan('chat-a', one({ port: 3000 }), '/p');
    expect(plan).toMatchObject({ port: 3000, portChosen: false });
    const info = await manager.start('chat-a', plan);
    expect(info).toMatchObject({ name: 'web', port: 3000, url: 'http://localhost:3000', running: true });
    expect(started[0]!.env).toEqual({ PATH: '/bin', PORT: '3000' });
    expect(manager.running('chat-a', 'WEB')?.port).toBe(3000);
  });
  it('gives a second chat its own port when the configured one is held by another chat', async () => {
    const { manager } = fakes({ listenAfter: 0 });
    await manager.start('chat-a', await manager.plan('chat-a', one({ port: 3000 }), '/a'));
    const second = await manager.plan('chat-b', one({ port: 3000 }), '/b');
    expect(second).toMatchObject({ port: 5000, portChosen: true });
    await manager.start('chat-b', second);
    expect(manager.list('chat-a')).toHaveLength(1);
    expect(manager.list('chat-b')[0]!.port).toBe(5000);
  });
  it('names the chat that holds a port, and refuses a port another program uses', async () => {
    const { manager, listening } = fakes({ listenAfter: 0 });
    const plan = await manager.plan('chat-a', one({ port: 3000 }), '/a');
    await manager.start('chat-a', plan);
    await expect(manager.start('chat-b', { ...plan })).rejects.toThrow(/chat chat-a/);
    listening.add(4000);
    await expect(manager.start('chat-b', await manager.plan('chat-b', one({ port: 4000 }), '/b'))).rejects.toThrow(/another program/);
  });
  it('fails with the output when the server exits or never listens, and leaves nothing behind', async () => {
    const exits = fakes({ exits: true });
    await expect(exits.manager.start('c', await exits.manager.plan('c', one(), '/p'))).rejects.toThrow(/exited before it listened[\s\S]*PORT variable[\s\S]*boot log/);
    expect(exits.manager.list('c')).toEqual([]);
    const silent = fakes();
    await expect(silent.manager.start('c', await silent.manager.plan('c', one({ port: 3000 }), '/p'))).rejects.toThrow(/did not listen on port 3000 in time/);
    expect(silent.killed).toEqual([3000]);
    expect(silent.manager.list('c')).toEqual([]);
  });
  it('stops when the turn is stopped', async () => {
    const { manager, killed } = fakes();
    const controller = new AbortController();
    controller.abort();
    await expect(manager.start('c', await manager.plan('c', one({ port: 3000 }), '/p'), { signal: controller.signal })).rejects.toThrow(PreviewError);
    expect(killed).toEqual([3000]);
  });
  it('keeps chats apart: logs and stop only reach the owner', async () => {
    const { manager, killed } = fakes({ listenAfter: 0 });
    await manager.start('chat-a', await manager.plan('chat-a', one({ port: 3000 }), '/a'));
    expect(() => manager.logs('chat-b', 'web')).toThrow(PreviewError);
    expect(manager.stop('chat-b', 'web')).toBe(false);
    expect(manager.logs('chat-a', 'web').output).toContain('ready');
    expect(manager.stop('chat-a', 'web')).toBe(true);
    expect(killed).toEqual([3000]);
    expect(manager.list('chat-a')).toEqual([]);
  });
  it('caps servers per chat, refuses a duplicate name, and closes a chat or everything', async () => {
    const { manager, killed } = fakes({ listenAfter: 0 });
    for (let index = 0; index < PREVIEW_LIMITS.perOwner; index++) await manager.start('c', await manager.plan('c', one({ name: `s${index}` }), '/p'));
    await expect(manager.plan('c', one({ name: 'extra' }), '/p')).rejects.toThrow(/Stop one first/);
    await expect(manager.plan('c', one({ name: 's0' }), '/p')).rejects.toThrow(/already running/);
    await manager.start('d', await manager.plan('d', one(), '/p'));
    manager.closeOwner('c');
    expect(killed).toHaveLength(PREVIEW_LIMITS.perOwner);
    expect(manager.list('d')).toHaveLength(1);
    manager.shutdownSync();
    expect(manager.list('d')).toEqual([]);
  });
});

describe('previewPromptNote', () => {
  const info = { name: 'web', owner: 'c', port: 1, url: 'http://localhost:1', running: true, autoVerify: true, startedAt: 0 };
  it('reminds only for running previews with auto-verify on', () => {
    expect(previewPromptNote([info])).toContain('"web" at http://localhost:1');
    expect(previewPromptNote([{ ...info, autoVerify: false }])).toBe('');
    expect(previewPromptNote([{ ...info, running: false }])).toBe('');
    expect(previewPromptNote([])).toBe('');
  });
});

describe.skipIf(process.platform === 'win32')('real dev server', () => {
  it('starts a real server on a chosen port, reads its output and stops the whole tree', async () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-preview-')));
    fs.writeFileSync(path.join(root, 'server.js'), `require('http').createServer((q, r) => r.end('ok')).listen(process.env.PORT, '127.0.0.1', () => console.log('listening-' + process.env.PORT + ' key=' + (process.env.OPENAI_API_KEY || 'none')));`);
    process.env.OPENAI_API_KEY = 'sk-must-not-leak';
    const manager = new DevServerManager({ launcher: nodeDevServerLauncher, ports: nodePreviewPorts, clock: systemPreviewClock });
    try {
      const plan = await manager.plan('c', parseLaunchConfig(json([{ name: 'web', command: process.execPath, args: ['server.js'] }]))[0]!, root);
      const info = await manager.start('c', plan, { timeoutMs: 20_000 });
      expect(await (await fetch(info.url)).text()).toBe('ok');
      const { output } = manager.logs('c', 'web');
      expect(output).toContain(`listening-${info.port}`);
      expect(output).toContain('key=none');
      expect(manager.stop('c', 'web')).toBe(true);
      for (let tries = 0; tries < 40 && await nodePreviewPorts.isListening(info.port); tries++) await systemPreviewClock.sleep(100);
      expect(await nodePreviewPorts.isListening(info.port)).toBe(false);
    } finally {
      delete process.env.OPENAI_API_KEY;
      manager.shutdownSync();
      fs.rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe('preview plan quoting by shell', () => {
  it('quotes for cmd.exe with double quotes and refuses a value cmd would act on, and for a POSIX shell with single quotes', async () => {
    const { quoteFor } = await import('../../../src/utils/shellQuote.js');
    expect(quoteFor('cmd', 'plain-arg_1.0')).toBe('plain-arg_1.0');
    expect(quoteFor('cmd', 'has space')).toBe('"has space"');
    const { shellQuote } = await import('../../../src/utils/shellQuote.js');
    expect(shellQuote("it's")).toBe("'it'\\''s'");
    expect(() => shellQuote('a\0b')).toThrow();
    expect(() => quoteFor('cmd', '$(calc)')).toThrow();
    expect(() => quoteFor('cmd', 'C:\\dir\\')).toThrow();
    for (const bad of ['a & b', 'x|y', '%PATH%', 'a^b', 'it\'s', 'say "hi"', 'a!b']) expect(() => quoteFor('cmd', bad)).toThrow(/cmd\.exe/);
    expect(quoteFor('posix', "it's")).toBe(`'it'\\''s'`);
  });
});
