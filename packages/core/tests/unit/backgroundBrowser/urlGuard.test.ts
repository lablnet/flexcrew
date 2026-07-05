import { describe, expect, it } from 'vitest';
import {
  BrowserUrlError,
  LocalRequestGuard,
  classifyBrowserUrl,
  describeBrowserOpen,
  isLocalAddress,
  isLocalHostname,
  parseBrowserUrl,
} from '../../../src/services/browser/background/urlGuard.js';
import { BrowserAccessPolicy } from '../../../src/services/browser/background/accessPolicy.js';

describe('parseBrowserUrl', () => {
  it('accepts only http and https', () => {
    expect(parseBrowserUrl(' https://Example.com/a?b=1 ')).toEqual({ url: 'https://example.com/a?b=1', host: 'example.com', local: false });
    for (const url of ['file:///etc/passwd', 'chrome://settings', 'javascript:alert(1)', 'data:text/html,hi', 'about:blank', 'flexcrew://x', 'ftp://example.com', 'not a url', '']) {
      expect(() => parseBrowserUrl(url), url).toThrow(BrowserUrlError);
    }
  });

  it('refuses credentials embedded in the address', () => {
    expect(() => parseBrowserUrl('https://user:pass@example.com/')).toThrow(/user name or password/);
    expect(() => parseBrowserUrl('https://user@example.com/')).toThrow(BrowserUrlError);
  });

  it('marks this computer and private networks as local, however the address is spelled', () => {
    for (const url of [
      'http://localhost:5173', 'http://app.localhost/', 'http://127.0.0.1:3000', 'http://127.1/', 'http://2130706433/', 'http://0x7f000001/',
      'http://0.0.0.0/', 'http://10.1.2.3/', 'http://172.16.0.1/', 'http://172.31.255.255/', 'http://192.168.1.10/',
      'http://169.254.169.254/latest/meta-data/', 'http://100.64.0.1/', 'http://[::1]/', 'http://[fd00::1]/', 'http://[fe80::1]/',
      'http://[::ffff:127.0.0.1]/', 'http://printer/', 'http://nas.local/', 'http://svc.internal/', 'http://router.lan/',
    ]) {
      expect(parseBrowserUrl(url).local, url).toBe(true);
    }
    for (const url of ['https://example.com', 'http://8.8.8.8/', 'http://172.32.0.1/', 'http://100.128.0.1/', 'http://[2606:4700::1111]/', 'https://localhost.example.com/']) {
      expect(parseBrowserUrl(url).local, url).toBe(false);
    }
  });

  it('classifies address literals and names', () => {
    expect(isLocalAddress('127.0.0.1')).toBe(true);
    expect(isLocalAddress('93.184.216.34')).toBe(false);
    expect(isLocalAddress('example.com')).toBe(false);
    expect(isLocalHostname('LOCALHOST.')).toBe(true);
  });
});

describe('classifyBrowserUrl', () => {
  it('treats a public name that resolves to a local address as local', async () => {
    expect((await classifyBrowserUrl('https://evil.example/', async () => ['127.0.0.1'])).local).toBe(true);
    expect((await classifyBrowserUrl('https://evil.example/', async () => ['93.184.216.34', '10.0.0.5'])).local).toBe(true);
    expect((await classifyBrowserUrl('https://ok.example/', async () => ['93.184.216.34'])).local).toBe(false);
  });

  it('does not resolve literals or already-local names, and tolerates lookup failures', async () => {
    const never = async () => { throw new Error('must not be called'); };
    expect((await classifyBrowserUrl('http://localhost:3000', never)).local).toBe(true);
    expect((await classifyBrowserUrl('http://8.8.8.8/', never)).local).toBe(false);
    expect((await classifyBrowserUrl('https://missing.example/', async () => { throw new Error('ENOTFOUND'); })).local).toBe(false);
  });
});

describe('BrowserAccessPolicy', () => {
  const site = parseBrowserUrl('https://example.com/');
  const dev = parseBrowserUrl('http://localhost:5173/');

  it('asks for the first page of a chat, then lets public sites through', () => {
    const policy = new BrowserAccessPolicy();
    expect(policy.approvalNeeded('chat-a', site)).toBe('first-open');
    expect(policy.hasOpened('chat-a')).toBe(false);
    policy.recordApproval('chat-a', site);
    expect(policy.approvalNeeded('chat-a', parseBrowserUrl('https://other.example/'))).toBeNull();
    expect(policy.approvalNeeded('chat-b', site)).toBe('first-open');
  });

  it('asks for every local host separately, even after the browser is open', () => {
    const policy = new BrowserAccessPolicy();
    policy.recordApproval('chat-a', site);
    expect(policy.approvalNeeded('chat-a', dev)).toBe('local-address');
    expect(policy.isLocalHostAllowed('chat-a', 'localhost')).toBe(false);
    policy.recordApproval('chat-a', dev);
    expect(policy.approvalNeeded('chat-a', dev)).toBeNull();
    expect(policy.isLocalHostAllowed('chat-a', 'localhost')).toBe(true);
    expect(policy.approvalNeeded('chat-a', parseBrowserUrl('http://192.168.1.1/'))).toBe('local-address');
    expect(policy.isLocalHostAllowed('chat-b', 'localhost')).toBe(false);
  });

  it('forgets a deleted chat', () => {
    const policy = new BrowserAccessPolicy();
    policy.recordApproval('chat-a', dev);
    policy.forget('chat-a');
    expect(policy.hasOpened('chat-a')).toBe(false);
    expect(policy.approvalNeeded('chat-a', dev)).toBe('local-address');
  });

  it('shows the address and site in the approval text', () => {
    expect(describeBrowserOpen(site, 'first-open')).toContain('Site: example.com');
    expect(describeBrowserOpen(dev, 'local-address')).toMatch(/local network[\s\S]*http:\/\/localhost:5173\//);
  });
});

describe('LocalRequestGuard', () => {
  const allowNone = () => false;

  it('blocks requests to local addresses unless that host was approved', async () => {
    const guard = new LocalRequestGuard(async () => ['93.184.216.34']);
    expect(await guard.blocks('https://example.com/app.js', allowNone)).toBe(false);
    expect(await guard.blocks('http://127.0.0.1:8080/admin', allowNone)).toBe(true);
    expect(await guard.blocks('ws://localhost:5173/hmr', allowNone)).toBe(true);
    expect(await guard.blocks('http://169.254.169.254/latest/meta-data/', allowNone)).toBe(true);
    expect(await guard.blocks('http://localhost:5173/', (host) => host === 'localhost')).toBe(false);
    expect(await guard.blocks('http://192.168.1.1/', (host) => host === 'localhost')).toBe(true);
  });

  it('blocks public names that resolve locally, and caches the lookup', async () => {
    let lookups = 0;
    let now = 0;
    const guard = new LocalRequestGuard(async () => { lookups += 1; return ['10.0.0.7']; }, () => now);
    expect(await guard.blocks('https://rebind.example/a', allowNone)).toBe(true);
    expect(await guard.blocks('https://rebind.example/b', allowNone)).toBe(true);
    expect(lookups).toBe(1);
    now = 61_000;
    await guard.blocks('https://rebind.example/c', allowNone);
    expect(lookups).toBe(2);
  });

  it('never lets a page reach local files or browser internals, and leaves inline data alone', async () => {
    const guard = new LocalRequestGuard(async () => []);
    for (const url of ['file:///etc/passwd', 'chrome://settings', 'devtools://devtools/x', 'not a url']) {
      expect(await guard.blocks(url, () => true), url).toBe(true);
    }
    for (const url of ['data:image/png;base64,AAAA', 'blob:https://example.com/1', 'about:blank']) {
      expect(await guard.blocks(url, allowNone), url).toBe(false);
    }
  });
});
