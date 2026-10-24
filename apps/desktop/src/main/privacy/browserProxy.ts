import crypto from 'node:crypto';
import dns from 'node:dns';
import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import { browserUrlAllowed, isLoopbackHost } from '@flexcrew/core/services/privacy/policy.js';
import { privacyConfiguration } from '@flexcrew/core/services/privacy/runtime.js';
import { withPrivateBrowserNetwork } from '@flexcrew/core/services/privacy/nodeBoundary.js';
import { isLocalAddress } from '@flexcrew/core/services/browser/background/urlGuard.js';
import { recordPrivateBrowserBlock } from './blockedSites.js';

function createCheckedLookup(requestedHost: string) {
  const allowLocal = isLoopbackHost(requestedHost);
  return (
    hostname: string,
    options: dns.LookupOptions | ((err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void),
    callback?: (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void,
  ) => {
    const opts = typeof options === 'function' ? {} : options;
    const cb = typeof options === 'function' ? options : callback!;
    dns.lookup(hostname, { ...opts, all: true }, (err, addresses) => {
      if (err) { cb(err, ''); return; }
      const list = Array.isArray(addresses) ? addresses : [];
      if (!list.length) { cb(new Error('DNS lookup returned no addresses.'), ''); return; }
      if (!allowLocal && list.some(entry => isLocalAddress(entry.address))) {
        cb(Object.assign(new Error('Blocked local/private DNS resolution in private mode.'), { code: 'EACCES' }), '');
        return;
      }
      if (opts.all) {
        cb(null, list);
      } else {
        cb(null, list[0].address, list[0].family);
      }
    });
  };
}

/** Local filtering proxy: Chromium never resolves or connects directly to allowed websites. */
export class PrivateBrowserProxy {
  private server?: http.Server;
  private readonly sockets = new Set<Duplex>();
  private address?: string;
  private port?: number;
  private readonly username = 'flexcrew';
  private readonly password = crypto.randomBytes(24).toString('hex');
  private readonly expectedAuthHeader: Buffer;

  constructor() {
    const token = Buffer.from(`${this.username}:${this.password}`).toString('base64');
    this.expectedAuthHeader = Buffer.from(`Basic ${token}`);
  }

  credentials(): { username: string; password: string } {
    return { username: this.username, password: this.password };
  }

  authHeader(): string {
    return this.expectedAuthHeader.toString('utf8');
  }

  private isAuthorized(header: string | string[] | undefined): boolean {
    if (typeof header !== 'string') return false;
    const provided = Buffer.from(header);
    if (provided.length !== this.expectedAuthHeader.length) return false;
    return crypto.timingSafeEqual(provided, this.expectedAuthHeader);
  }

  private isSelfTarget(hostname: string, port: number): boolean {
    const clean = hostname.replace(/^\[|\]$/g, '');
    return this.port !== undefined && port === this.port && isLoopbackHost(clean);
  }

  async start(): Promise<void> {
    if (this.server) return;
    const server = http.createServer((request, response) => {
      if (!this.isAuthorized(request.headers['proxy-authorization'])) {
        response.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="FlexCrew"' }).end('Proxy authentication required.');
        return;
      }
      if (!request.url || !browserUrlAllowed(privacyConfiguration(), request.url)) {
        if (request.url) recordPrivateBrowserBlock(request.url);
        response.writeHead(403).end('Blocked by FlexCrew private mode.');
        return;
      }
      let target: URL;
      let targetPort: number;
      try {
        target = new URL(request.url);
        if (target.protocol !== 'http:') throw new Error('Use CONNECT for HTTPS.');
        targetPort = target.port ? Number(target.port) : 80;
        if (!Number.isInteger(targetPort) || targetPort < 1 || targetPort > 65535 || this.isSelfTarget(target.hostname, targetPort)) {
          throw new Error('Invalid proxy target port.');
        }
      } catch { response.writeHead(400).end(); return; }
      withPrivateBrowserNetwork(() => {
        const { 'proxy-authorization': _auth, 'proxy-connection': _connection, ...headers } = request.headers;
        const cleanHost = target.hostname.replace(/^\[|\]$/g, '');
        const upstream = http.request(target, {
          method: request.method,
          headers: { ...headers, host: target.host },
          agent: false,
          lookup: createCheckedLookup(cleanHost) as http.RequestOptions['lookup'],
        }, result => {
          response.writeHead(result.statusCode ?? 502, result.headers);
          result.pipe(response);
        });
        upstream.setTimeout(60_000, () => upstream.destroy());
        upstream.on('error', () => { if (!response.headersSent) response.writeHead(502); response.end(); });
        request.on('aborted', () => upstream.destroy());
        response.on('close', () => upstream.destroy());
        request.pipe(upstream);
      });
    });
    server.on('connect', (request, client, head) => {
      if (!this.isAuthorized(request.headers['proxy-authorization'])) {
        client.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="FlexCrew"\r\nConnection: close\r\n\r\n');
        return;
      }
      let target: URL;
      let targetPort: number;
      try {
        target = new URL(`https://${request.url}`);
        targetPort = target.port ? Number(target.port) : 443;
        if (
          target.pathname !== '/'
          || target.search
          || target.hash
          || !Number.isInteger(targetPort)
          || targetPort < 1
          || targetPort > 65535
          || this.isSelfTarget(target.hostname, targetPort)
          || !browserUrlAllowed(privacyConfiguration(), target.href)
        ) throw new Error('Blocked');
      } catch { recordPrivateBrowserBlock(`https://${request.url}`); client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
      withPrivateBrowserNetwork(() => {
        const cleanHost = target.hostname.replace(/^\[|\]$/g, '');
        const upstream = net.connect({
          host: cleanHost,
          port: targetPort,
          lookup: createCheckedLookup(cleanHost) as net.TcpNetConnectOpts['lookup'],
        });
        this.track(upstream);
        upstream.setTimeout(60_000, () => upstream.destroy());
        upstream.once('connect', () => {
          client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          if (head.length) upstream.write(head);
          client.pipe(upstream).pipe(client);
        });
        upstream.on('error', () => client.destroy());
        client.on('error', () => upstream.destroy());
        client.on('close', () => upstream.destroy());
        upstream.on('close', () => client.destroy());
      });
    });
    // Plain HTTP upgrades are refused. Secure WebSockets travel through the checked CONNECT tunnel.
    server.on('upgrade', (_request, socket) => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'));
    server.on('connection', socket => { if (this.sockets.size >= 128) socket.destroy(); else this.track(socket); });
    server.on('clientError', (_error, socket) => socket.destroy());
    server.headersTimeout = 15_000;
    server.requestTimeout = 60_000;
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const address = server.address();
    if (!address || typeof address === 'string') { server.close(); throw new Error('Could not start the private browser network boundary.'); }
    this.server = server;
    this.port = address.port;
    this.address = `http://127.0.0.1:${address.port}`;
  }

  private track(socket: Duplex): void {
    this.sockets.add(socket);
    socket.once('close', () => this.sockets.delete(socket));
  }

  proxyAddress(): string {
    if (!this.address) throw new Error('Private browser networking is unavailable, so browser access is blocked. Restart FlexCrew to retry, or keep browser internet blocked in Settings → Privacy.');
    return this.address;
  }

  proxyPort(): number | undefined {
    return this.port;
  }

  dispose(): void {
    this.sockets.forEach(socket => socket.destroy());
    this.server?.close();
    this.server = undefined;
    this.address = undefined;
    this.port = undefined;
  }
}

export const privateBrowserProxy = new PrivateBrowserProxy();
