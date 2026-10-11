import { describe, expect, it, vi } from 'vitest';
import type { WebContents } from 'electron';
vi.mock('../settings/settingsService.js', () => ({ desktopSettings: { proxySettings: () => ({}) } }));
import { configureDataHubProxy, readDataHubProxyConfig } from './browserProxy.js';

describe('built-in browser proxy routing', () => {
  it('clears previous routing and connections when no proxy is selected', async () => {
    const setProxy = vi.fn().mockResolvedValue(undefined);
    const closeAllConnections = vi.fn().mockResolvedValue(undefined);
    const contents = { session: { setProxy, closeAllConnections } } as unknown as WebContents;
    await configureDataHubProxy(contents);
    expect(setProxy).toHaveBeenCalledWith({ mode: 'direct' });
    expect(closeAllConnections).toHaveBeenCalledOnce();
  });
  it('configures only the supplied session and never places passwords in proxy rules', async () => {
    const setProxy = vi.fn().mockResolvedValue(undefined);
    const contents = { session: { setProxy, closeAllConnections: vi.fn().mockResolvedValue(undefined) }, on: vi.fn(), setWebRTCIPHandlingPolicy: vi.fn() } as unknown as WebContents;
    const config = readDataHubProxyConfig({ url: 'http://proxy.example:8080', username: 'user', password: 'secret' });
    await configureDataHubProxy(contents, config);
    expect(setProxy).toHaveBeenCalledWith({ mode: 'fixed_servers', proxyRules: 'http://proxy.example:8080', proxyBypassRules: '' });
    expect(JSON.stringify(setProxy.mock.calls)).not.toContain('secret');
  });
});
