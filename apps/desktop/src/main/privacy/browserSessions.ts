import type { Session, WebContents } from 'electron';
import { browserUrlAllowed } from '@flexcrew/core/services/privacy/policy.js';
import { privacyConfiguration } from '@flexcrew/core/services/privacy/runtime.js';
import { privateBrowserProxy } from './browserProxy.js';
import { recordPrivateBrowserBlock } from './blockedSites.js';

const browserSessions = new WeakSet<Session>();
const installed = new WeakSet<Session>();
const loginWired = new WeakSet<WebContents>();
type RequestListener = (details: Electron.OnBeforeRequestListenerDetails, callback: (response: Electron.CallbackResponse) => void) => void;

/** Turn an Electron URL match pattern into a regex; every regex metacharacter is escaped before `*` becomes `.*`. */
function urlPatternRegExp(pattern: string): RegExp {
  if (pattern === '<all_urls>') return /^.*$/;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- escaped above
  return new RegExp(`^${escaped}$`);
}

/** Compose with existing request guards; Electron otherwise replaces earlier onBeforeRequest listeners. */
export function guardPrivateSession(session: Session, devOrigin?: string): void {
  if (installed.has(session)) return;
  installed.add(session);
  let parsedDevOrigin: string | undefined;
  if (devOrigin) {
    try { parsedDevOrigin = new URL(devOrigin).origin; } catch { /* ignore malformed dev origin */ }
  }
  const register = session.webRequest.onBeforeRequest.bind(session.webRequest);
  const guardedRegister = (first: Electron.WebRequestFilter | RequestListener | null, second?: RequestListener | null): void => {
    const listener = typeof first === 'function' || first === null ? first : second;
    const patterns = first && typeof first === 'object' ? first.urls.map(urlPatternRegExp) : undefined;
    const guard: RequestListener = (details, callback) => {
      if (privacyConfiguration().privateMode) {
        let allowed = false;
        const isBrowser = browserSessions.has(session);
        try {
          const url = new URL(details.url);
          if (isBrowser) {
            allowed = ['about:', 'data:', 'blob:'].includes(url.protocol)
              || browserUrlAllowed(privacyConfiguration(), details.url);
          } else {
            allowed = ['file:', 'about:', 'data:', 'blob:', 'devtools:'].includes(url.protocol)
              || (!!parsedDevOrigin && url.origin === parsedDevOrigin);
          }
        } catch { /* malformed addresses fail closed */ }
        if (!allowed) { if (isBrowser) recordPrivateBrowserBlock(details.url); callback({ cancel: true }); return; }
      }
      if (listener && (!patterns || patterns.some(pattern => pattern.test(details.url)))) listener(details, callback);
      else callback({});
    };
    // Install without a filter: privacy must see requests outside another guard's filter too.
    register(guard);
  };
  session.webRequest.onBeforeRequest = guardedRegister;
  session.webRequest.onBeforeRequest(null);
}

/** Proxy exceptions apply to these browser partitions only, never the app's model/voice/network clients. */
export async function configurePrivateBrowser(contents: WebContents): Promise<boolean> {
  if (!privacyConfiguration().privateMode) return false;
  if (privacyConfiguration().privateBrowserAccess === 'blocked') throw new Error('Browser internet is blocked in private mode. Change browser access in Settings → Privacy.');
  guardPrivateSession(contents.session);
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  if (!loginWired.has(contents) && typeof contents.on === 'function') {
    loginWired.add(contents);
    contents.on('login', (event, _request, authInfo, callback) => {
      const port = privateBrowserProxy.proxyPort();
      if (authInfo.isProxy && authInfo.host === '127.0.0.1' && port !== undefined && authInfo.port === port) {
        event.preventDefault();
        const creds = privateBrowserProxy.credentials();
        callback(creds.username, creds.password);
      }
    });
  }
  await contents.session.setProxy({ mode: 'fixed_servers', proxyRules: privateBrowserProxy.proxyAddress(), proxyBypassRules: '<-loopback>' });
  await contents.session.closeAllConnections();
  // Grant the browser channel only after the enforced proxy is installed successfully.
  browserSessions.add(contents.session);
  return true;
}
