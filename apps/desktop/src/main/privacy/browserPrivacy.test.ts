import { afterEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import type { Session, WebContents } from 'electron';
import { privacyPreferencesSchema } from '@flexcrew/core/services/privacy/policy.js';
import { configurePrivacy } from '@flexcrew/core/services/privacy/runtime.js';
import { guardPrivateSession, configurePrivateBrowser } from './browserSessions.js';
import { PrivateBrowserProxy, privateBrowserProxy } from './browserProxy.js';

afterEach(() => { configurePrivacy({ ...privacyPreferencesSchema.parse({}), providers: [] }); vi.restoreAllMocks(); });
const configure = () => configurePrivacy({ ...privacyPreferencesSchema.parse({ privateMode: true, privateBrowserAccess: 'sites', privateBrowserSites: ['example.com', 'other.example.com', '127.0.0.1'] }), providers: [] });
type Listener = (details: Electron.OnBeforeRequestListenerDetails, callback: (response: Electron.CallbackResponse) => void) => void;

function fakeSession() {
  let listener: Listener;
  const session = {
    webRequest: { onBeforeRequest: (next: Listener) => { listener = next; } },
    setProxy: vi.fn(async () => {}), closeAllConnections: vi.fn(async () => {}),
  } as unknown as Session;
  const request = (url: string) => new Promise<Electron.CallbackResponse>(resolve => listener({ url } as Electron.OnBeforeRequestListenerDetails, resolve));
  return { session, request };
}

describe('private browser sessions', () => {
  it('keeps host partitions blocked even when a website exception exists', async () => {
    configure();
    const fake = fakeSession();
    guardPrivateSession(fake.session);
    expect(await fake.request('https://example.com')).toEqual({ cancel: true });
    expect(await fake.request('file:///application/index.html')).toEqual({});
  });

  it('blocks IP-literal requests from host partitions, where hostname resolver rules do not apply', async () => {
    configure();
    const fake = fakeSession();
    guardPrivateSession(fake.session);
    // nosemgrep: javascript.lang.security.detect-insecure-websocket.detect-insecure-websocket -- fixture URLs that the guard must cancel
    for (const url of ['http://93.184.216.34/', 'https://[2606:4700:4700::1111]/', 'ws://10.0.0.5:8080/']) {
      expect(await fake.request(url)).toEqual({ cancel: true });
    }
  });

  it('composes replacement request listeners and their filters with the privacy gate', async () => {
    configure();
    vi.spyOn(privateBrowserProxy, 'proxyAddress').mockReturnValue('http://127.0.0.1:9876');
    const fake = fakeSession();
    const contents = { session: fake.session, setWebRTCIPHandlingPolicy: vi.fn() } as unknown as WebContents;
    expect(await configurePrivateBrowser(contents)).toBe(true);
    const existing = vi.fn((_details: unknown, callback: (response: Electron.CallbackResponse) => void) => callback({ cancel: true }));
    fake.session.webRequest.onBeforeRequest({ urls: ['https://example.com/*'] }, existing);
    expect(await fake.request('https://example.com/resource')).toEqual({ cancel: true });
    expect(existing).toHaveBeenCalledOnce();
    expect(await fake.request('https://other.example.com/resource')).toEqual({});
    expect(await fake.request('https://example.com.evil.com/resource')).toEqual({ cancel: true });
    fake.session.webRequest.onBeforeRequest(null);
    expect(await fake.request('https://forbidden.invalid/redirect')).toEqual({ cancel: true });
    expect(fake.session.setProxy).toHaveBeenCalledWith({ mode: 'fixed_servers', proxyRules: 'http://127.0.0.1:9876', proxyBypassRules: '<-loopback>' });
  });
});

describe('real filtering proxy', () => {
  it('forwards allowed HTTP and refuses disallowed HTTP and CONNECT destinations', async context => {
    configure();
    const origin = http.createServer((_request, response) => response.end('allowed origin'));
    origin.listen(0, '127.0.0.1');
    try { await once(origin, 'listening'); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EPERM') { context.skip('The host test sandbox denies loopback listeners.'); return; }
      throw error;
    }
    const originPort = (origin.address() as net.AddressInfo).port;
    const proxy = new PrivateBrowserProxy();
    await proxy.start();
    const port = Number(new URL(proxy.proxyAddress()).port);
    const get = (path: string, auth = true) => new Promise<{ code: number; text: string }>((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path, headers: auth ? { 'Proxy-Authorization': proxy.authHeader() } : {} }, response => {
        let text = '';
        response.on('data', chunk => { text += chunk; });
        response.on('end', () => resolve({ code: response.statusCode!, text }));
      }).on('error', reject);
    });
    try {
      expect((await get(`http://127.0.0.1:${originPort}/page`, false)).code).toBe(407);
      expect(await get(`http://127.0.0.1:${originPort}/page`)).toEqual({ code: 200, text: 'allowed origin' });
      expect((await get('http://forbidden.invalid/data')).code).toBe(403);
      const client = net.connect({ host: '127.0.0.1', port });
      const reply = new Promise<string>(resolve => client.once('data', chunk => resolve(chunk.toString())));
      client.write(`CONNECT forbidden.invalid:443 HTTP/1.1\r\nHost: forbidden.invalid:443\r\nProxy-Authorization: ${proxy.authHeader()}\r\n\r\n`);
      expect(await reply).toContain('403 Forbidden');
      client.destroy();
    } finally { proxy.dispose(); origin.closeAllConnections(); await new Promise<void>(resolve => origin.close(() => resolve())); }
  });
});
