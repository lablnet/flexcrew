import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

/**
 * A stand-in for the FlexCrew cloud for the `sync` group: the desktop sign-in exchange, `/api/auth/me` and the
 * `/api/sync` endpoints with the server's rules (lease, append from the tail, gap). In memory, no packages.
 * It does not check the sign-in secret (that is covered by the server's own tests); it checks the rules sync relies on.
 */
export const CLOUD_TOKEN = 'fcd_test_token';

export async function startFakeCloud() {
  const chats = new Map(); // id -> { id, title, syncKey, origin, owner, leaseUntil, updatedAt, messages: [] }
  const log = [];
  let seq = 0;
  const wire = chat => ({
    id: chat.id, title: chat.title, model: null, pinned: false, archived: false, metaRev: 0, syncKey: chat.syncKey, origin: chat.origin,
    leaseOwner: chat.leaseUntil > Date.now() ? chat.owner : null, updatedAt: chat.updatedAt,
    tailClientId: [...chat.messages].reverse().find(m => m.clientId)?.clientId ?? null,
  });
  const make = (title, syncKey, origin) => {
    const chat = { id: randomUUID(), title, syncKey, origin, owner: null, leaseUntil: 0, updatedAt: new Date().toISOString(), messages: [] };
    chats.set(chat.id, chat);
    return chat;
  };

  const server = createServer((request, response) => {
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      const url = new URL(request.url, 'http://x');
      const send = (status, value) => { response.statusCode = status; response.setHeader('Content-Type', 'application/json'); response.end(value === undefined ? '' : JSON.stringify(value)); };
      const fail = (status, code, message, details) => send(status, { error: { code, message, details } });
      const input = body ? JSON.parse(body) : {};
      log.push(`${request.method} ${url.pathname}`);
      if (request.method === 'POST' && url.pathname === '/api/desktop-auth/token') return send(200, { token: CLOUD_TOKEN, expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
      if (request.headers.authorization !== `Bearer ${CLOUD_TOKEN}`) return fail(401, 'unauthorized', 'Sign in.');
      if (url.pathname === '/api/auth/me') return send(200, { email: 'sync-test@example.com' });
      if (url.pathname === '/api/desktop-auth/logout') return send(204);
      const match = url.pathname.match(/^\/api\/sync\/chats(?:\/([^/]+)(?:\/(lease|messages))?)?$/);
      if (!match) return fail(404, 'not_found', 'No such route.');
      const [, id, part] = match;
      if (!id) {
        if (request.method === 'POST') {
          const existing = [...chats.values()].find(c => c.syncKey === input.syncKey);
          return send(200, wire(existing ?? make(input.title, input.syncKey, 'desktop')));
        }
        const since = url.searchParams.get('since');
        return send(200, { chats: [...chats.values()].filter(c => !since || c.updatedAt > since).map(wire) });
      }
      const chat = chats.get(id);
      if (!chat) return fail(404, 'not_found', 'Chat not found');
      if (!part) {
        if (request.method !== 'DELETE') return fail(405, 'method', 'No.');
        if (chat.origin !== 'desktop') return fail(409, 'conflict', 'Only chats started on the desktop can be deleted.');
        chats.delete(id);
        return send(204);
      }
      if (part === 'lease') {
        if (request.method === 'DELETE') { if (chat.owner === url.searchParams.get('device')) { chat.owner = null; chat.leaseUntil = 0; } return send(204); }
        if (chat.leaseUntil > Date.now() && chat.owner !== input.device && !input.takeOver) return fail(409, 'lease_held', 'Open on another device.');
        chat.owner = input.device; chat.leaseUntil = Date.now() + 300_000;
        return send(200, wire(chat));
      }
      if (request.method === 'GET') {
        const after = Number(url.searchParams.get('after') ?? 0);
        return send(200, { messages: chat.messages.filter(m => m.seq > after) });
      }
      if (chat.owner !== input.device || chat.leaseUntil <= Date.now()) return fail(409, 'lease_held', 'Take the lease first.');
      const tail = wire(chat).tailClientId;
      if ((input.afterClientId ?? null) !== tail) return fail(409, 'gap', 'Out of step.', { tailClientId: tail });
      for (const m of input.messages) chat.messages.push({ seq: ++seq, id: randomUUID(), clientId: m.clientId, parentClientId: m.parentClientId ?? null, role: m.role, kind: m.kind ?? 'text', content: m.content, createdAt: m.createdAt ?? new Date().toISOString() });
      chat.updatedAt = new Date().toISOString();
      return send(200, { ok: true });
    });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    chats, log,
    /** A chat started on the web, with its messages. */
    addWebChat(title, messages) {
      const chat = make(title, null, 'web');
      for (const [role, content] of messages) chat.messages.push({ seq: ++seq, id: randomUUID(), clientId: null, parentClientId: null, role, kind: 'text', content, createdAt: new Date().toISOString() });
      return chat;
    },
    /** A chat another computer saved under its own name, with the messages it uploaded. */
    addDesktopChat(title, syncKey, messages) {
      const chat = make(title, syncKey, 'desktop');
      for (const [role, content] of messages) chat.messages.push({ seq: ++seq, id: randomUUID(), clientId: randomUUID(), parentClientId: null, role, kind: 'text', content, createdAt: new Date().toISOString() });
      return chat;
    },
    /** A message written on the web into a chat the desktop already syncs. */
    addMessage(chat, role, content) {
      chat.messages.push({ seq: ++seq, id: randomUUID(), clientId: null, parentClientId: null, role, kind: 'text', content, createdAt: new Date().toISOString() });
      chat.updatedAt = new Date().toISOString();
    },
    /** What the cloud holds for a chat the desktop uploaded under `syncKey`. */
    byKey: key => [...chats.values()].find(c => c.syncKey === key),
    /** Another device (the web composer, another computer) takes the chat. */
    holdLease(chat, who) { chat.owner = who; chat.leaseUntil = Date.now() + 300_000; },
    close: () => server.close(),
  };
}
