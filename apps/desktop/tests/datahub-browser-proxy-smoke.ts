import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { BrowserWindow, WebContentsView } from 'electron';
import { session } from 'electron';
import { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';
import { readDataHubProxyConfig } from '../src/main/browser/browserProxy.js';

/** Check proxy parsing without allowing malformed settings or credentials into browser rules/errors. */
function verifyProxySettings(): void {
  assert.equal(readDataHubProxyConfig({}), undefined);
  const parsed = readDataHubProxyConfig({ url: 'http://user:p%40ss@proxy.example:8080' })!;
  assert.equal(parsed.network.proxyRules, 'http://proxy.example:8080');
  assert.deepEqual(parsed.credentials, { username: 'user', password: 'p@ss' });
  assert.equal(readDataHubProxyConfig({ url: 'https://proxy.example' })!.port, 443);
  assert.equal(readDataHubProxyConfig({ url: 'socks5://proxy.example' })!.port, 1080);
  for (const settings of [
    { url: 'bad-secret-value' },
    { url: 'file:///secret' },
    { url: 'http://user:secret@host/path' },
    { url: 'socks5://user:secret@host' },
    { username: 'secret' },
    { url: 'http://host', password: 'secret' },
  ]) {
    assert.throws(
      () => readDataHubProxyConfig(settings),
      (error: Error) => {
        assert(!error.message.includes('secret'));
        return true;
      }
    );
  }
}

/** Exercise real HTTP proxy auth, subresources, bypass, credential isolation and failed-proxy routing. */
export async function verifyDataHubProxy(window: BrowserWindow): Promise<void> {
  verifyProxySettings();
  const keys = ['FLEXCREW', 'AGENTBUILD'].flatMap((prefix) =>
    ['URL', 'USERNAME', 'PASSWORD', 'BYPASS'].map((key) => `${prefix}_DATAHUB_PROXY_${key}`)
  );
  const saved = new Map(keys.map((key) => [key, process.env[key]]));
  const baseline = await session.defaultSession.resolveProxy('http://datahub-proxy.invalid');
  const expectedAuth = 'Basic ' + Buffer.from('env-user:env-pass').toString('base64');
  const proxied: string[] = [];
  let directRequests = 0;
  let badCredentials = false;
  const proxy = createServer((request, response) => {
    if (request.headers['proxy-authorization'] !== expectedAuth || badCredentials) {
      response.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="DataHub test proxy"' });
      response.end('Proxy authentication required');
      return;
    }
    proxied.push(request.url ?? '');
    response.setHeader('Content-Type', 'text/html');
    response.end(
      request.url?.endsWith('/asset')
        ? 'asset through proxy'
        : '<title>Proxy fixture</title><h1>Via authenticated proxy</h1>'
    );
  });
  const direct = createServer((_request, response) => {
    directRequests++;
    response.end('<title>Direct fixture</title><h1>Bypassed proxy</h1>');
  });
  const browser = new DataHubBrowserService();
  browser.attachWindow(window);
  /** Start isolated servers on ephemeral local ports. */
  const listen = async (server: ReturnType<typeof createServer>) => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return (server.address() as { port: number }).port;
  };
  /** Reset only test-owned proxy variables between cases. */
  const configure = (url: string, bypass = '') => {
    for (const key of keys) delete process.env[key];
    process.env.FLEXCREW_DATAHUB_PROXY_URL = url;
    process.env.FLEXCREW_DATAHUB_PROXY_BYPASS = bypass;
  };
  try {
    const proxyPort = await listen(proxy);
    const directPort = await listen(direct);
    configure(`http://inline-user:inline-pass@127.0.0.1:${proxyPort}`);
    process.env.FLEXCREW_DATAHUB_PROXY_USERNAME = 'env-user';
    process.env.FLEXCREW_DATAHUB_PROXY_PASSWORD = 'env-pass';
    browser.setBounds('proxy-auth', { x: 0, y: 0, width: 550, height: 550 });
    const page = (await browser.command('proxy-auth', {
      action: 'navigate',
      url: 'http://datahub-proxy.invalid/probe',
    })) as { title: string };
    assert.equal(page.title, 'Proxy fixture');
    assert(proxied.includes('http://datahub-proxy.invalid/probe'));
    const view = window.contentView.children.at(-1) as WebContentsView;
    assert.equal(
      await view.webContents.executeJavaScript("fetch('/asset').then(r=>r.text())"),
      'asset through proxy'
    );
    assert(proxied.includes('http://datahub-proxy.invalid/asset'));

    // Simulate an origin's Basic-auth challenge and an unexpected proxy host.
    let prevented = false;
    let credentials: unknown[] | undefined;
    view.webContents.emit(
      'login',
      {
        preventDefault: () => {
          prevented = true;
        },
      },
      { url: 'http://origin.invalid/' },
      { isProxy: false, host: '127.0.0.1', port: proxyPort, scheme: 'basic', realm: 'origin' },
      (...args: unknown[]) => {
        credentials = args;
      }
    );
    assert.equal(prevented, false);
    assert.equal(credentials, undefined);
    view.webContents.emit(
      'login',
      {
        preventDefault: () => {
          prevented = true;
        },
      },
      { url: 'http://origin.invalid/' },
      {
        isProxy: true,
        host: 'wrong-proxy.invalid',
        port: proxyPort,
        scheme: 'basic',
        realm: 'proxy',
      },
      (...args: unknown[]) => {
        credentials = args;
      }
    );
    assert.equal(prevented, true);
    assert.deepEqual(credentials, []);
    browser.close('proxy-auth');

    configure(`http://127.0.0.1:${proxyPort}`, '127.0.0.1');
    browser.setBounds('proxy-bypass', { x: 0, y: 0, width: 550, height: 550 });
    const bypassed = (await browser.command('proxy-bypass', {
      action: 'navigate',
      url: `http://127.0.0.1:${directPort}/bypassed`,
    })) as { title: string };
    assert.equal(bypassed.title, 'Direct fixture');
    assert(directRequests > 0);
    browser.close('proxy-bypass');

    configure('socks5://127.0.0.1:1080');
    browser.setBounds('proxy-socks', { x: 0, y: 0, width: 550, height: 550 });
    // Snapshot creates/configures the partition without attempting an external connection.
    await browser.command('proxy-socks', { action: 'wait', milliseconds: 0 }).catch(() => {});
    const socksView = window.contentView.children.at(-1) as WebContentsView;
    assert.match(
      await socksView.webContents.session.resolveProxy('http://datahub-proxy.invalid'),
      /SOCKS5 127\.0\.0\.1:1080/
    );
    browser.close('proxy-socks');

    badCredentials = true;
    configure(`http://127.0.0.1:${proxyPort}`, '<-loopback>');
    process.env.FLEXCREW_DATAHUB_PROXY_USERNAME = 'env-user';
    process.env.FLEXCREW_DATAHUB_PROXY_PASSWORD = 'wrong-password';
    browser.setBounds('proxy-rejected', { x: 0, y: 0, width: 550, height: 550 });
    await assert.rejects(
      browser.command('proxy-rejected', {
        action: 'navigate',
        url: 'http://datahub-proxy.invalid/rejected',
      })
    );
    browser.close('proxy-rejected');

    proxy.closeAllConnections();
    await new Promise<void>((resolve) => proxy.close(() => resolve()));
    const before = directRequests;
    configure(`http://127.0.0.1:${proxyPort}`, '<-loopback>');
    browser.setBounds('proxy-unavailable', { x: 0, y: 0, width: 550, height: 550 });
    await assert.rejects(
      browser.command('proxy-unavailable', {
        action: 'navigate',
        url: `http://127.0.0.1:${directPort}/no-fallback`,
      }),
      /ERR_PROXY|ERR_TUNNEL/
    );
    assert.equal(
      directRequests,
      before,
      'An unavailable proxy must not fall back to a direct connection'
    );
    assert.equal(
      await session.defaultSession.resolveProxy('http://datahub-proxy.invalid'),
      baseline
    );
    console.log(
      'PASS: DataHub proxy configuration, HTTP auth, subresources, bypass, SOCKS5 routing, credential isolation, rejected credentials, and no direct fallback'
    );
  } finally {
    browser.dispose();
    proxy.closeAllConnections();
    proxy.close();
    direct.closeAllConnections();
    direct.close();
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
