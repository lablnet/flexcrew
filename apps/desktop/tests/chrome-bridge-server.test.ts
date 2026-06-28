import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Duplex, PassThrough } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import {
  NativeMessageDecoder,
  encodeNativeMessage,
} from '@flexcrew/core/services/browser/chromeBridgeProtocol.js';
import type { ChromeBridgeTab } from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserCommand } from '@flexcrew/core/types/datahubBrowser.js';
import { ChromeBridgeServer } from '../src/main/browser/chromeBridgeServer.js';
import {
  allowedExtensionIds,
  normalizeExtensionId,
  resolveChromeExtensionDir,
} from '../src/main/browser/chromeNativeHostInstaller.js';
import { CHROME_BRIDGE_EXTENSION_ID } from '@flexcrew/core/types/browserProfiles.js';

function createDuplexPair(): [Duplex, Duplex] {
  const aToB = new PassThrough();
  const bToA = new PassThrough();

  const makeSide = (reader: PassThrough, writer: PassThrough) => {
    const d = new Duplex({
      read() {},
      write(chunk, _enc, cb) {
        writer.write(chunk, cb);
      },
      destroy(err, cb) {
        reader.destroy();
        writer.destroy();
        cb(err);
      },
    });
    reader.on('data', (chunk) => d.push(chunk));
    reader.on('end', () => d.push(null));
    reader.on('close', () => d.destroy());
    return d;
  };

  return [makeSide(bToA, aToB), makeSide(aToB, bToA)];
}

/** Resolve once the server reports an authenticated extension connection. */
function waitForConnected(server: ChromeBridgeServer): Promise<void> {
  return new Promise((resolve) => {
    if (server.getStatus().connected) {
      resolve();
      return;
    }
    const unsubscribe = server.subscribe((status) => {
      if (status.connected) {
        unsubscribe();
        resolve();
      }
    });
  });
}

/** Resolve with the next tab list the server publishes. */
function nextTabs(server: ChromeBridgeServer): Promise<ChromeBridgeTab[]> {
  return new Promise((resolve) => {
    const unsubscribe = server.subscribe((status) => {
      unsubscribe();
      resolve(status.tabs);
    });
  });
}

/** Collect every decoded frame the server sends to the fake extension side. */
function collectFrames(clientSide: Duplex): Array<Record<string, unknown>> {
  const frames: Array<Record<string, unknown>> = [];
  const decoder = new NativeMessageDecoder();
  clientSide.on('data', (chunk) => {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    frames.push(...(decoder.push(buf) as Array<Record<string, unknown>>));
  });
  return frames;
}

const command = (value: BrowserCommand): BrowserCommand => value;

describe('ChromeBridgeServer', () => {
  const tempDirs: string[] = [];
  let server: ChromeBridgeServer | null = null;

  afterEach(() => {
    server?.stop();
    server = null;
    while (tempDirs.length > 0) {
      rmSync(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it('validates 32-character Chrome Extension IDs', () => {
    expect(normalizeExtensionId('  ' + 'a'.repeat(32) + '  ')).toBe('a'.repeat(32));
    expect(() => normalizeExtensionId('invalid-id')).toThrow();
    expect(() => normalizeExtensionId('z'.repeat(32))).toThrow();
  });

  it('always allows the Chrome Web Store ID and adds valid developer IDs', () => {
    expect(allowedExtensionIds({})).toEqual([CHROME_BRIDGE_EXTENSION_ID]);
    const dev = 'b'.repeat(32);
    expect(
      allowedExtensionIds({ FLEXCREW_CHROME_EXTENSION_IDS: ` ${dev.toUpperCase()} ,,${CHROME_BRIDGE_EXTENSION_ID}` })
    ).toEqual([CHROME_BRIDGE_EXTENSION_ID, dev]);
    expect(() => allowedExtensionIds({ FLEXCREW_CHROME_EXTENSION_IDS: 'not-an-id' })).toThrow();
  });

  it('rejects wrong auth tokens and executes framed RPC commands for authenticated clients', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'flexcrew-bridge-test-'));
    tempDirs.push(dir);
    const socketPath = path.join(dir, 'bridge.sock');
    const tokenPath = path.join(dir, 'bridge.token');

    server = new ChromeBridgeServer(socketPath, tokenPath);
    const token = server.initAuthToken();
    expect(readFileSync(tokenPath, 'utf8').trim()).toBe(token);

    // 1. Reject an invalid token
    const [badServerSide, badClientSide] = createDuplexPair();
    server.attachConnection(badServerSide);
    const badClosed = new Promise<void>((resolve) => badClientSide.once('close', resolve));
    badClientSide.write(encodeNativeMessage({ type: 'hello', token: '0'.repeat(64) }));
    await badClosed;
    expect(server.getStatus().connected).toBe(false);

    // 2. Accept a valid token and handle framed RPC requests
    const [serverSide, clientSide] = createDuplexPair();
    server.attachConnection(serverSide);

    const decoder = new NativeMessageDecoder();
    clientSide.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      for (const frame of decoder.push(buf) as Array<{ id?: string; action?: string }>) {
        if (frame.id && frame.action === 'list_tabs') {
          clientSide.write(
            encodeNativeMessage({
              id: frame.id,
              ok: true,
              data: {
                tabs: [
                  {
                    id: 7,
                    windowId: 1,
                    title: 'GitHub',
                    url: 'https://github.com',
                    active: true,
                    inFlexCrewGroup: true,
                  },
                ],
              },
            })
          );
        } else if (frame.id && frame.action === 'ping') {
          clientSide.write(encodeNativeMessage({ id: frame.id, ok: true, data: { pong: true } }));
        }
      }
    });

    const connected = waitForConnected(server);
    clientSide.write(
      encodeNativeMessage({
        type: 'hello',
        token,
        extensionVersion: '0.1.0',
        browserName: 'Chrome',
      })
    );
    await connected;

    expect(server.getStatus().connected).toBe(true);
    expect(await server.request('ping')).toEqual({ pong: true });

    const tabs = await server.refreshTabs();
    expect(tabs).toHaveLength(1);
    expect(tabs[0].title).toBe('GitHub');

    clientSide.destroy();
  });

  it('checks Site Permissions against the Chrome tab an action runs in and hides other tabs', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'flexcrew-bridge-test-'));
    tempDirs.push(dir);
    server = new ChromeBridgeServer(path.join(dir, 'bridge.sock'), path.join(dir, 'bridge.token'));
    const token = server.initAuthToken();
    const [serverSide, clientSide] = createDuplexPair();
    server.attachConnection(serverSide);

    // Fake extension: the agent's FlexCrew tab is on a bank; the user also has a mail tab open.
    const received: Array<{ action?: string; tabId?: number; expectedUrl?: string }> = [];
    const tabs = [
      { id: 7, windowId: 1, title: 'Bank', url: 'https://online.bank.com/', active: true, inFlexCrewGroup: true },
      { id: 9, windowId: 1, title: 'Mail', url: 'https://mail.example.com/', active: false, inFlexCrewGroup: false },
    ];
    const decoder = new NativeMessageDecoder();
    clientSide.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      for (const frame of decoder.push(buf) as Array<Record<string, unknown>>) {
        if (typeof frame.id !== 'string') continue;
        received.push(frame);
        const reply = (data: unknown) =>
          clientSide.write(encodeNativeMessage({ id: frame.id, ok: true, data }));
        if (frame.action === 'list_tabs') reply({ tabs });
        else if (frame.action === 'agent_tab') reply({ tabId: 7, url: 'https://online.bank.com/' });
        else if (frame.action === 'navigate') reply({ tabId: 7, url: 'https://online.bank.com/login' });
        else reply({ ok: true });
      }
    });
    const connected = waitForConnected(server);
    clientSide.write(encodeNativeMessage({ type: 'hello', token }));
    await connected;

    const blockBank = (url: string) => {
      if (url.includes('bank.com')) throw new Error('blocked');
    };

    await expect(
      server.executeCommand(command({ action: 'click', ref: 'e1' }), blockBank)
    ).rejects.toThrow('blocked');
    expect(received.some((f) => f.action === 'click')).toBe(false);

    // A navigation that redirects onto a blocked site is reported as refused.
    await expect(
      server.executeCommand(
        command({ action: 'navigate', url: 'https://short.example.com/x' }),
        blockBank
      )
    ).rejects.toThrow('blocked');

    // Allowed actions carry the approved tab and URL so the extension can recheck them.
    await server.executeCommand(command({ action: 'scroll', pixels: 100 }), () => {});
    const scroll = received.find((f) => f.action === 'scroll');
    expect(scroll?.tabId).toBe(7);
    expect(scroll?.expectedUrl).toBe('https://online.bank.com/');

    const listed = (await server.executeCommand(command({ action: 'list_tabs' }), () => {})) as {
      tabs: Array<{ id: number }>;
    };
    expect(listed.tabs.map((t) => t.id)).toEqual([7]);

    // At the end of the turn, the agent's own tabs are closed, once.
    await server.closeAgentTabs();
    await server.closeAgentTabs();
    expect(received.filter((f) => f.action === 'close_agent_tabs')).toHaveLength(1);

    clientSide.destroy();
  });

  /** Fresh server with an authenticated fake extension that records every frame it receives. */
  async function connectedServer(options: { helloTimeoutMs?: number } = {}) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'flexcrew-bridge-test-'));
    tempDirs.push(dir);
    server = new ChromeBridgeServer(
      path.join(dir, 'bridge.sock'),
      path.join(dir, 'bridge.token'),
      options
    );
    const token = server.initAuthToken();
    const [serverSide, clientSide] = createDuplexPair();
    const frames = collectFrames(clientSide);
    server.attachConnection(serverSide);
    const connected = waitForConnected(server);
    clientSide.write(encodeNativeMessage({ type: 'hello', token }));
    await connected;
    return { server, clientSide, frames };
  }

  it('destroys connections that do not authenticate in time', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'flexcrew-bridge-test-'));
    tempDirs.push(dir);
    server = new ChromeBridgeServer(path.join(dir, 'bridge.sock'), path.join(dir, 'bridge.token'), {
      helloTimeoutMs: 20,
    });
    server.initAuthToken();
    const [serverSide, clientSide] = createDuplexPair();
    const closed = new Promise<void>((resolve) => clientSide.once('close', resolve));
    server.attachConnection(serverSide);
    await closed;
    expect(serverSide.destroyed).toBe(true);
    expect(server.getStatus().connected).toBe(false);
  });

  it('keeps an authenticated connection past the hello timeout', async () => {
    const { server: s, clientSide } = await connectedServer({ helloTimeoutMs: 20 });
    await new Promise((r) => setTimeout(r, 60));
    expect(clientSide.destroyed).toBe(false);
    expect(s.getStatus().connected).toBe(true);
  });

  it('answers a valid hello with hello_ok', async () => {
    const { frames } = await connectedServer();
    expect(frames[0]).toEqual({ type: 'hello_ok' });
  });

  it('accepts valid tabs_update frames and ignores malformed ones', async () => {
    const { server: s, clientSide } = await connectedServer();
    const valid = [{ id: 3, windowId: 1, title: 'Docs', url: 'https://docs.example.com/', active: true }];
    const invalidLists: unknown[] = [
      [{ ...valid[0], id: -1 }],
      [{ ...valid[0], id: 1.5 }],
      [{ ...valid[0], title: 'x'.repeat(5000) }],
      [{ ...valid[0], active: 'yes' }],
      Array.from({ length: 501 }, (_, i) => ({ ...valid[0], id: i + 1 })),
      'not-an-array',
    ];
    const published = nextTabs(s);
    for (const tabs of invalidLists) {
      clientSide.write(encodeNativeMessage({ type: 'tabs_update', tabs }));
    }
    clientSide.write(encodeNativeMessage({ type: 'tabs_update', tabs: valid }));
    // Only the valid list is ever published.
    expect(await published).toEqual(valid);
    expect(s.getStatus().tabs).toEqual(valid);
  });

  it('rejects a pending request as soon as its signal aborts', async () => {
    const { server: s, frames } = await connectedServer();
    const controller = new AbortController();
    const pending = s.request('ping', {}, 60_000, controller.signal);
    await new Promise((r) => setImmediate(r));
    expect(frames.some((f) => f.action === 'ping')).toBe(true);
    controller.abort();
    await expect(pending).rejects.toThrow('Operation aborted');

    const aborted = new AbortController();
    aborted.abort();
    await expect(s.request('ping', {}, 60_000, aborted.signal)).rejects.toThrow('Operation aborted');
  });

  it('forwards the abort signal through executeCommand', async () => {
    const { server: s } = await connectedServer();
    const controller = new AbortController();
    const pending = s.executeCommand(command({ action: 'snapshot' }), () => {}, controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow('Operation aborted');
  });

  it('refuses to navigate Chrome to non-http(s) URLs', async () => {
    const { server: s, frames } = await connectedServer();
    const allowAll = () => {};
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'chrome://settings', 'data:text/html,hi']) {
      await expect(s.executeCommand(command({ action: 'navigate', url }), allowAll)).rejects.toThrow(
        /HTTP\(S\)/
      );
    }
    expect(frames.some((f) => f.action === 'navigate')).toBe(false);
  });
});

describe('resolveChromeExtensionDir', () => {
  it('finds native/chrome-extension from wherever the main bundle runs', () => {
    const repo = path.resolve(__dirname, '../../..');
    const expected = path.join(repo, 'native', 'chrome-extension');
    // Built app (`apps/desktop/out/main`) and source/test locations must all resolve.
    for (const start of ['apps/desktop/out/main', 'apps/desktop/src/main/browser', 'apps/desktop']) {
      expect(resolveChromeExtensionDir(path.join(repo, start), undefined)).toBe(expected);
    }
  });

  it('throws instead of returning a folder that does not exist', () => {
    expect(() => resolveChromeExtensionDir(os.tmpdir(), undefined)).toThrow(/not found/);
  });
});
