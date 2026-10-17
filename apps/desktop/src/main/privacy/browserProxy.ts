import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import { browserUrlAllowed } from '@flexcrew/core/services/privacy/policy.js';
import { privacyConfiguration } from '@flexcrew/core/services/privacy/runtime.js';
import { withPrivateBrowserNetwork } from '@flexcrew/core/services/privacy/nodeBoundary.js';
import { recordPrivateBrowserBlock } from './blockedSites.js';

/** Local filtering proxy: Chromium never resolves or connects directly to allowed websites. */
export class PrivateBrowserProxy {
  private server?: http.Server;
  private readonly sockets = new Set<Duplex>();
  private address?: string;

  async start(): Promise<void> {
    if (this.server) return;
    const server = http.createServer((request, response) => {
      if (!request.url || !browserUrlAllowed(privacyConfiguration(), request.url)) {
        if (request.url) recordPrivateBrowserBlock(request.url);
        response.writeHead(403).end('Blocked by FlexCrew private mode.');
        return;
      }
      let target: URL;
      try {
        target = new URL(request.url);
        if (target.protocol !== 'http:') throw new Error('Use CONNECT for HTTPS.');
      } catch { response.writeHead(400).end(); return; }
      withPrivateBrowserNetwork(() => {
        const { 'proxy-authorization': _auth, 'proxy-connection': _connection, ...headers } = request.headers;
        const upstream = http.request(target, { method: request.method, headers: { ...headers, host: target.host }, agent: false }, result => {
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
      let target: URL;
      try {
        target = new URL(`https://${request.url}`);
        if (target.pathname !== '/' || target.search || target.hash || !browserUrlAllowed(privacyConfiguration(), target.href)) throw new Error('Blocked');
      } catch { recordPrivateBrowserBlock(`https://${request.url}`); client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
      withPrivateBrowserNetwork(() => {
        const upstream = net.connect({ host: target.hostname.replace(/^\[|\]$/g, ''), port: Number(target.port || 443) });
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

  dispose(): void {
    this.sockets.forEach(socket => socket.destroy());
    this.server?.close();
    this.server = undefined;
    this.address = undefined;
  }
}

export const privateBrowserProxy = new PrivateBrowserProxy();
