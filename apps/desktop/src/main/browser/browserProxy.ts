import type { ProxyConfig, WebContents } from 'electron';
import { desktopSettings } from '../settings/settingsService.js';
import { configurePrivateBrowser } from '../privacy/browserSessions.js';

interface ProxySettings {
  url?: string;
  username?: string;
  password?: string;
  bypass?: string;
}
export interface DataHubProxyConfig {
  network: ProxyConfig;
  host: string;
  port: number;
  credentials?: { username: string; password: string };
}

/** Parse explicit settings or environment defaults without exposing credentials in errors/rules. */
export function readDataHubProxyConfig(
  settings: ProxySettings = desktopSettings.proxySettings()
): DataHubProxyConfig | undefined {
  if (!settings.url?.trim()) {
    if (settings.username || settings.password || settings.bypass?.trim())
      throw new Error(
        'A proxy URL is required when proxy credentials or bypass rules are configured.'
      );
    return;
  }
  try {
    const url = new URL(settings.url.trim());
    if (
      !['http:', 'https:', 'socks5:'].includes(url.protocol) ||
      !url.hostname ||
      (url.pathname !== '/' && url.pathname !== '') ||
      url.search ||
      url.hash
    )
      throw new Error('Invalid proxy URL');
    const username = settings.username ?? decodeURIComponent(url.username);
    const password = settings.password ?? decodeURIComponent(url.password);
    if (password && !username) throw new Error('Password requires username');
    if (url.protocol === 'socks5:' && (username || password))
      throw new Error('SOCKS authentication');
    const port = Number(
      url.port || (url.protocol === 'https:' ? 443 : url.protocol === 'http:' ? 80 : 1080)
    );
    return {
      network: {
        mode: 'fixed_servers',
        // Chromium ignores URL userinfo in proxy rules; credentials belong only in the login handler.
        proxyRules: `${url.protocol}//${url.hostname}:${port}`,
        proxyBypassRules: settings.bypass?.trim() || '',
      },
      host: url.hostname.replace(/^\[|\]$/g, '').toLowerCase(),
      port,
      ...(username ? { credentials: { username, password } } : {}),
    };
  } catch {
    throw new Error(
      'Invalid DataHub proxy configuration. Use an http://, https://, or socks5:// host and optional port, without a path. SOCKS5 authentication is unsupported; HTTP proxy credentials require a username.'
    );
  }
}

/** Configure only this DataHub partition and answer only its configured proxy's auth challenges. */
export async function configureDataHubProxy(
  contents: WebContents,
  config?: DataHubProxyConfig,
  onAuthFailure: (error: Error) => void = () => {}
): Promise<void> {
  if (await configurePrivateBrowser(contents)) return;
  if (!config) {
    // A reopened browser may reuse a partition previously configured with a proxy.
    await contents.session.setProxy({ mode: 'direct' });
    await contents.session.closeAllConnections();
    return;
  }
  const attempts = new Map<string, number>();
  contents.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) attempts.clear();
  });
  contents.on('login', (event, details, auth, callback) => {
    if (!auth.isProxy) return; // Never send proxy credentials to a website's HTTP login prompt.
    event.preventDefault();
    const host = auth.host.replace(/^\[|\]$/g, '').toLowerCase();
    const key = `${details.url}:${auth.scheme}:${auth.realm}`;
    const previous = attempts.get(key) ?? 0;
    if (host !== config.host || auth.port !== config.port || !config.credentials || previous > 0) {
      onAuthFailure(
        new Error(
          'DataHub proxy authentication failed. Check the configured proxy host, username, and password.'
        )
      );
      callback();
      return;
    }
    if (attempts.size >= 128) attempts.delete(attempts.keys().next().value!);
    attempts.set(key, previous + 1);
    callback(config.credentials.username, config.credentials.password);
  });
  // Keep browser WebRTC from creating direct UDP connections outside the configured proxy.
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  await contents.session.setProxy(config.network);
  // Partitions may be reused after closing a chat; discard connections using prior settings.
  await contents.session.closeAllConnections();
}
