import { afterEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import net from 'node:net';
import dns from 'node:dns';
import dgram from 'node:dgram';
import childProcess, { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { browserUrlAllowed, localModelEndpoint, privacyPreferencesSchema, privacyStatus, type PrivacyConfiguration } from '../../src/services/privacy/policy.js';
import { assertPrivateModel, configurePrivacy, privateHostAddressAllowed } from '../../src/services/privacy/runtime.js';
import { installPrivateNodeBoundary, withPrivateNativeRuntime } from '../../src/services/privacy/nodeBoundary.js';
import { withPrivateWebAccess } from '../../src/services/privacy/webAccess.js';
import { privateProcessLaunch } from '../../src/services/privacy/processBoundary.js';
import { createChatModel } from '../../src/llm/factory.js';
import { DEFAULT_AGENT_CONFIG } from '../../src/agent/constants.js';
import { setProviderCredentialResolver } from '../../src/llm/credentials.js';
import { desktopAgentConfig } from '../../src/services/settings/agentConfig.js';
import { settingsSchema } from '../../src/services/settings/types.js';
import { withChatModel } from '../../src/services/settings/chatModel.js';
import { HypermachineManager } from '../../src/execution/hypermachine/HypermachineManager.js';
import type { NativeHypervisorDriver, VmConfig } from '../../src/types/hypermachine.js';
import { chatTitleModel } from '../../src/services/session/automaticChatTitle.js';
import { Workspace } from '../../src/workspace/Workspace.js';
import { protectedShareMasks } from '../../src/execution/hypermachine/WorkspaceMounts.js';
import { protectedCommand } from '../../src/execution/protectedCommand.js';

const defaults = privacyPreferencesSchema.parse({});
const provider = { id: 'ollama', endpoint: 'http://127.0.0.1:11434', model: 'local:latest' };
const privateConfig = (extra: Partial<PrivacyConfiguration> = {}): PrivacyConfiguration => ({ ...defaults, privateMode: true, privateModel: 'ollama:local:latest', providers: [provider], ...extra });
let restore: (() => void) | undefined;
afterEach(() => { restore?.(); restore = undefined; configurePrivacy({ ...defaults, providers: [] }); setProviderCredentialResolver(undefined); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('private policy', () => {
  it('defaults to blocked channels and normalizes explicit website rules', () => {
    expect(defaults).toMatchObject({ privateMode: false, privateBrowserAccess: 'blocked', privateShellInternet: false });
    expect(privacyPreferencesSchema.parse({ privateBrowserSites: [' EXAMPLE.com ', '', '*.example.com', 'example.com'] }).privateBrowserSites).toEqual(['example.com', '*.example.com']);
    for (const value of ['https://example.com', 'example.com/path', '*example.com', 'example.com.evil/', 'user@example.com', '.example.com']) {
      expect(() => privacyPreferencesSchema.parse({ privateBrowserSites: [value] })).toThrow();
    }
  });

  it('does not confuse remote providers or cloud CLIs with local models', () => {
    expect(localModelEndpoint(provider)?.hostname).toBe('127.0.0.1');
    expect(localModelEndpoint({ id: 'compatible', endpoint: 'http://[::1]:1234/v1' })).toBeDefined();
    for (const candidate of [
      { id: 'ollama', endpoint: 'https://models.example.com' },
      { id: 'claude-cli', endpoint: 'local://claude-cli' },
      { id: 'compatible', endpoint: 'http://localhost.evil.com' },
      { id: 'compatible', endpoint: 'http://secret@localhost:1234/v1' },
    ]) expect(localModelEndpoint(candidate)).toBeUndefined();
  });

  it('checks exact domains, explicit subdomains, redirects, websocket hosts and schemes', () => {
    const config = privateConfig({ privateBrowserAccess: 'sites', privateBrowserSites: ['example.com', '*.assets.example.com'] });
    for (const url of ['https://example.com/path', 'https://img.assets.example.com/x', 'wss://example.com/live']) expect(browserUrlAllowed(config, url)).toBe(true);
    for (const url of ['https://example.com.evil.com', 'https://evil-example.com', 'https://assets.example.com', 'https://login.example.com', 'ftp://example.com', 'https://user:pass@example.com']) expect(browserUrlAllowed(config, url)).toBe(false);
    expect(browserUrlAllowed(privateConfig(), 'http://localhost:5173')).toBe(false);
    expect(privacyStatus(config)).toBe('Private · Internet exceptions');
    expect(privacyStatus(privateConfig())).toBe('Private · Offline');
    const local = privateConfig({ privateBrowserAccess: 'sites', privateBrowserSites: ['localhost:5173', '[::1]:3000'] });
    expect(browserUrlAllowed(local, 'http://localhost:5173')).toBe(true);
    expect(browserUrlAllowed(local, 'http://localhost:5174')).toBe(false);
    expect(browserUrlAllowed(local, 'http://[::1]:3000')).toBe(true);
  });

  it('restricts every model to the selected enabled local configuration', () => {
    configurePrivacy(privateConfig({ privateBrowserAccess: 'all', privateShellInternet: true }));
    expect(() => assertPrivateModel('ollama:local:latest', provider.endpoint)).not.toThrow();
    for (const model of ['openai:gpt-test', 'claude-cli:default', 'ollama:other', 'ollama:remote:cloud']) expect(() => assertPrivateModel(model)).toThrow('Private mode');
    expect(() => assertPrivateModel('ollama:local:latest', 'http://127.0.0.1:9999')).toThrow();
    expect(privateHostAddressAllowed('127.0.0.1', 11434)).toBe(true);
    expect(privateHostAddressAllowed('127.0.0.1', 1234)).toBe(false);
    expect(() => withPrivateNativeRuntime(true, () => 'allowed')).not.toThrow();
    configurePrivacy(privateConfig());
    expect(() => withPrivateNativeRuntime(true, () => 'must not run')).toThrow();
    expect(chatTitleModel('ollama:local:latest', 'openai:gpt-test')).toBe('ollama:local:latest');
  });

  it('overrides cloud defaults and per-chat choices without modifying stored preferences', () => {
    const settings = settingsSchema.parse({ version: 1, revision: 0, defaultProvider: 'openai', providers: [provider], preferences: privateConfig() });
    const config = desktopAgentConfig(settings, '/tmp');
    expect(config.model).toBe('ollama:local:latest');
    expect(config.safetyCheckModel).toBe(config.model);
    expect(config.exploreModel).toBe(config.model);
    expect(config.offeredModels).toEqual([config.model]);
    expect(withChatModel(config, settings, 'openai:gpt-test')).toBe(config);
    expect(settings.defaultProvider).toBe('openai');
  });

  it('blocks retained, streamed and tool-bound cloud models before any request', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    setProviderCredentialResolver(() => ({ apiKey: 'fixture', baseURL: 'https://api.openai.com/v1' }));
    const cloud = createChatModel({ ...DEFAULT_AGENT_CONFIG, model: 'openai:gpt-test' });
    const bound = cloud.bindTools!([]);
    configurePrivacy(privateConfig());
    await expect(cloud.invoke('secret')).rejects.toThrow('Private mode');
    await expect(cloud.stream('secret')).rejects.toThrow('Private mode');
    await expect(bound.invoke('secret')).rejects.toThrow('Private mode');
    expect(fetcher).not.toHaveBeenCalled();
    expect(() => createChatModel({ ...DEFAULT_AGENT_CONFIG, model: 'claude-cli:default' })).toThrow('Private mode');
  });
});

describe('Node network boundary', () => {
  it('runs a prepared protected shell through one OS boundary, preserving its offline profile', context => {
    if (!offlineSandbox) { context.skip('No supported host sandbox is installed.'); return; }
    configurePrivacy(privateConfig());
    type Launch = { file: string; args: string[]; cwd?: string };
    const prototype = childProcess.ChildProcess.prototype as unknown as { spawn(options: Launch): number };
    const osLaunch = vi.spyOn(prototype, 'spawn').mockReturnValue(0);
    restore = installPrivateNodeBoundary();
    const launch = protectedCommand('echo offline', { cwd: '/tmp', roots: [] });
    prototype.spawn({ file: launch.executable, args: [launch.executable, ...launch.args], cwd: '/tmp' });
    const actual = osLaunch.mock.calls[0][0];
    expect(actual.file).toBe(launch.executable);
    expect(actual.args.filter(arg => arg === launch.executable)).toHaveLength(1);
    if (process.platform === 'darwin') expect(actual.args[2]).not.toContain('(allow network*)');
    else expect(actual.args).toContain('--unshare-net');
  });

  it('lets only web tools connect, and only while the web tools switch is on', async () => {
    const originalConnect = vi.spyOn(net.Socket.prototype, 'connect').mockImplementation(function (this: net.Socket) { return this; });
    configurePrivacy(privateConfig({ privateWebTools: true }));
    expect(privacyStatus(privateConfig({ privateWebTools: true }))).toBe('Private · Internet exceptions');
    restore = installPrivateNodeBoundary();
    expect(() => net.connect({ host: '198.51.100.1', port: 443 })).toThrow('Private mode');
    const result = await withPrivateWebAccess('Web search', async () => { net.connect({ host: '198.51.100.1', port: 443 }).destroy(); return 'ran'; });
    expect(result).toBe('ran');
    expect(originalConnect).toHaveBeenCalledOnce();
    // Browser and shell exceptions never reach the web tools: with the switch off they are told why.
    configurePrivacy(privateConfig({ privateBrowserAccess: 'all', privateShellInternet: true }));
    const refused = await withPrivateWebAccess('Web search', async () => 'ran');
    expect(refused).toContain('Allow web tools');
    expect(originalConnect).toHaveBeenCalledOnce();
  });

  it('denies TCP, DNS, UDP and Unix-socket bypasses before reaching the network', async () => {
    configurePrivacy(privateConfig({ privateBrowserAccess: 'all', privateShellInternet: true }));
    const originalConnect = vi.spyOn(net.Socket.prototype, 'connect').mockImplementation(function (this: net.Socket) { return this; });
    restore = installPrivateNodeBoundary();
    const local = net.connect({ host: '127.0.0.1', port: 11434 });
    expect(originalConnect).toHaveBeenCalledOnce();
    local.destroy();
    expect(() => net.connect({ host: '198.51.100.1', port: 443 })).toThrow('Private mode');
    expect(() => net.connect({ path: '/tmp/daemon.sock', host: '127.0.0.1', port: 11434 })).toThrow('Private mode');
    expect(() => net.connect({ host: '127.0.0.1', port: 11434, lookup: dns.lookup })).toThrow('Private mode');
    expect(originalConnect).toHaveBeenCalledOnce();
    expect(() => dns.lookup('secret.example.com', () => {})).toThrow('Private mode');
    await expect(dns.promises.lookup('secret.example.com')).rejects.toThrow('Private mode');
    expect(() => new dns.Resolver().resolve4('secret.example.com', () => {})).toThrow('Private mode');
    const udp = dgram.createSocket('udp4');
    expect(() => udp.send('secret', 53, '198.51.100.1')).toThrow('Private mode');
    udp.close();
  });

  it('allows real local inference HTTP, but blocks host TCP, DNS, UDP and Unix-socket bypasses', async context => {
    const server = http.createServer((_request, response) => response.end('local inference'));
    server.listen(0, '127.0.0.1');
    try { await once(server, 'listening'); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EPERM') { context.skip('The host test sandbox denies loopback listeners.'); return; }
      throw error;
    }
    const address = server.address() as net.AddressInfo;
    configurePrivacy(privateConfig({ providers: [{ ...provider, endpoint: `http://127.0.0.1:${address.port}` }], privateBrowserAccess: 'all', privateShellInternet: true }));
    restore = installPrivateNodeBoundary();
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/api/chat`);
      expect(await response.text()).toBe('local inference');
      expect(() => net.connect({ host: '198.51.100.1', port: 443 })).toThrow('Private mode');
      expect(() => net.connect({ path: '/tmp/daemon.sock', host: '127.0.0.1', port: address.port })).toThrow('Private mode');
      expect(() => net.connect({ host: '127.0.0.1', port: address.port, lookup: dns.lookup })).toThrow('Private mode');
      expect(() => dns.lookup('secret.example.com', () => {})).toThrow('Private mode');
      await expect(dns.promises.lookup('secret.example.com')).rejects.toThrow('Private mode');
      expect(() => new dns.Resolver().resolve4('secret.example.com', () => {})).toThrow('Private mode');
      const udp = dgram.createSocket('udp4');
      expect(() => udp.send('secret', 53, '198.51.100.1')).toThrow('Private mode');
      udp.close();
      await expect(fetch('https://external.invalid')).rejects.toThrow();
    } finally { restore(); restore = undefined; server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
  });

  it('preserves normal HTTP and process execution when private mode is off', async () => {
    restore = installPrivateNodeBoundary();
    const child = spawn(process.execPath, ['-e', 'console.log("normal")'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    const [code] = await once(child, 'exit');
    expect(code).toBe(0);
    expect(output).toContain('normal');
  });

  it('delegates local SDK HTTP connections, but never remote SDK HTTP connections', async () => {
    configurePrivacy(privateConfig());
    const connect = vi.spyOn(net.Socket.prototype, 'connect').mockImplementation(() => { throw new Error('fixture transport reached'); });
    restore = installPrivateNodeBoundary();
    // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request -- loopback fixture; the test spies on the socket
    await expect(fetch('http://127.0.0.1:11434/api/tags')).rejects.toThrow();
    expect(connect).toHaveBeenCalled();
    const localCalls = connect.mock.calls.length;
    await expect(fetch('https://external-fixture.invalid')).rejects.toThrow();
    expect(connect.mock.calls).toHaveLength(localCalls);
  });
});

describe('native guest privacy', () => {
  it('masks settings under ancestor mounts and refuses direct writable settings shares', () => {
    const share = { tag: 'work', hostPath: '/home/example', guestPath: '/workspace', readOnly: false };
    expect(protectedShareMasks([share], ['/home/example/.flexcrew/settings'])).toEqual(['/workspace/.flexcrew/settings']);
    expect(() => protectedShareMasks([{ ...share, hostPath: '/home/example/.flexcrew/settings/nested' }], ['/home/example/.flexcrew/settings'])).toThrow('protected settings');
  });

  it('keeps saved policy inaccessible through workspace edits and symlink aliases', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'flexcrew-private-files-'));
    vi.stubEnv('FLEXCREW_HOME', path.join(home, 'runtime'));
    const settings = path.join(home, 'runtime', 'settings');
    mkdirSync(settings, { recursive: true });
    writeFileSync(path.join(settings, 'config.json'), '{"privateMode":true}');
    symlinkSync(settings, path.join(home, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
    configurePrivacy(privateConfig());
    try {
      const workspace = new Workspace(home, false);
      expect(workspace.isInScope(path.join(settings, 'config.json'))).toBe(false);
      expect(workspace.isInScope(path.join(home, 'alias', 'config.json'))).toBe(false);
      expect(workspace.writeFile(path.join(settings, 'config.json'), '{}')).toContain('Refusing');
      expect(workspace.isInScope(path.join(home, 'ordinary.txt'))).toBe(true);
      expect(() => privateProcessLaunch('/bin/echo', ['example'], home, 'win32')).toThrow('Private shell isolation');
    } finally { rmSync(home, { recursive: true, force: true }); }
  });

  it('boots an offline guest and rejects network requests before touching the driver', async () => {
    configurePrivacy(privateConfig());
    let running = false;
    const start = vi.fn(async (_config: VmConfig) => { running = true; });
    const driver: NativeHypervisorDriver = {
      backendName: 'kvm', isSupported: () => true,
      getReadiness: () => ({ ready: true, message: 'fixture', sharedDirectories: true, internet: true, networkDisabled: true }),
      getHealth: () => ({ state: running ? 'running' : 'stopped', backend: 'kvm', networkEnabled: false }),
      start, stop: async () => { running = false; }, execute: vi.fn(async () => ({ exitCode: 0, stdout: 'offline', stderr: '', durationMs: 1 })),
    };
    const manager = new HypermachineManager(driver);
    expect((await manager.run({ cmd: 'echo offline' })).stdout).toBe('offline');
    expect(start.mock.calls[0][0].network).toBe(false);
    await expect(manager.run({ cmd: 'curl example.com', network: true })).rejects.toThrow('Private mode');
    expect(start).toHaveBeenCalledOnce();
  });
});

const offlineSandbox = process.platform === 'darwin' && existsSync('/usr/bin/sandbox-exec')
  || process.platform === 'linux' && ['/usr/bin/bwrap', '/bin/bwrap'].some(existsSync);
describe.skipIf(!offlineSandbox)('real offline process isolation', () => {
  it('runs Node and a descendant while denying even loopback network access', async context => {
    const server = net.createServer(socket => socket.end());
    server.listen(0, '127.0.0.1');
    try { await once(server, 'listening'); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EPERM') { context.skip('The host test sandbox denies loopback listeners.'); return; }
      throw error;
    }
    const { port } = server.address() as net.AddressInfo;
    const connectScript = `const s=require('net').connect(${port},'127.0.0.1');s.on('connect',()=>{console.log('LEAK');s.end();process.exitCode=1});s.on('error',()=>console.log('BLOCKED'));setTimeout(()=>{s.destroy();console.log('BLOCKED')},500).unref();`;
    const descendant = `const c=require('child_process').spawn(process.execPath,['-e',${JSON.stringify(connectScript)}],{stdio:'inherit'});c.on('exit',code=>{process.exitCode=code});`;
    configurePrivacy(privateConfig());
    const launch = privateProcessLaunch(process.execPath, ['-e', descendant]);
    const child = spawn(launch.file, launch.args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    try {
      const [code] = await once(child, 'exit');
      expect(output).not.toContain('LEAK');
      expect(output).toContain('BLOCKED');
      expect(code).toBe(0);
    } finally { server.close(); }
  });
});

describe('internet tools in private mode', () => {
  it('say private mode blocked them instead of reporting empty results', async () => {
    const { WebSearchTool } = await import('../../src/tools/web/webSearch.js');
    const { configurePrivacy } = await import('../../src/services/privacy/runtime.js');
    const { privacyPreferencesSchema } = await import('../../src/services/privacy/policy.js');
    configurePrivacy({ ...privacyPreferencesSchema.parse({ privateMode: true }), providers: [] });
    try {
      const result = await new WebSearchTool()._call({ query: 'weather' });
      expect(result).toContain('private mode');
      expect(result).not.toContain('No web results');
    } finally { configurePrivacy({ ...privacyPreferencesSchema.parse({}), providers: [] }); }
  });
});

describe('private mode save rules', () => {
  it('probe the local server only when enabling or switching model', async () => {
    const { privateModeNeedsProbe } = await import('../../src/services/privacy/policy.js');
    const saved = { privateMode: true, privateModel: 'ollama:a' };
    expect(privateModeNeedsProbe(saved, { privateMode: true, privateModel: 'ollama:a' })).toBe(false);
    expect(privateModeNeedsProbe(saved, { privateMode: true, privateModel: 'ollama:b' })).toBe(true);
    expect(privateModeNeedsProbe({ ...saved, privateMode: false }, { privateMode: true, privateModel: 'ollama:a' })).toBe(true);
    expect(privateModeNeedsProbe(saved, { privateMode: false, privateModel: 'ollama:a' })).toBe(false);
  });
});
