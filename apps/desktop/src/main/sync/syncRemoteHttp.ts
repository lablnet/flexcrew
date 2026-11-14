import { GapError, LeaseHeldError, OfflineError, SignedOutError, type RemoteChat, type SyncRemote } from '@flexcrew/core/services/sync/syncEngine.js';
import type { RemoteMessage } from '@flexcrew/core/services/sync/applyDownload.js';

export interface HttpSyncRemoteDeps {
  apiUrl: string;
  /** The device token, or undefined when signed out. Read per call so a sign-out takes effect at once. */
  token(): string | undefined;
  device: string;
  fetch?: typeof fetch;
  /** Longest a single request may take before it counts as being offline (default 30 s). */
  timeoutMs?: number;
  /** The server said the token is not valid any more (revoked elsewhere). */
  onUnauthorized?(): void;
}

/** `/api/sync` over HTTPS. Maps the server's answers to the errors the engine understands. */
export function createHttpSyncRemote(deps: HttpSyncRemoteDeps): SyncRemote {
  const http = deps.fetch ?? fetch;

  async function call<T>(method: string, path: string, body?: unknown, empty?: T): Promise<T> {
    const token = deps.token();
    if (!token) throw new SignedOutError();
    let response: Response;
    try {
      response = await http(`${deps.apiUrl}/api/sync${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        // A request that never answers must not hold the sync round for ever.
        signal: AbortSignal.timeout(deps.timeoutMs ?? 30_000),
      });
    } catch { throw new OfflineError(); }
    if (response.status === 204) return empty as T;
    // Timing out while the body is still arriving is being offline, not an empty answer.
    const json = await response.json().catch((error: unknown) => { if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) throw new OfflineError(); return {}; }) as { error?: { code?: string; message?: string; details?: { tailClientId?: string | null } } } & Record<string, unknown>;
    if (response.ok) return json as T;
    if (response.status === 401) { deps.onUnauthorized?.(); throw new SignedOutError(); }
    const code = json.error?.code;
    if (response.status === 409 && code === 'lease_held') throw new LeaseHeldError();
    if (response.status === 409 && code === 'gap') throw new GapError(json.error?.details?.tailClientId ?? null);
    if (response.status >= 500) throw new OfflineError();
    throw new Error(json.error?.message ?? `Sync failed (${response.status}).`);
  }

  return {
    upsertChat: (input) => call<RemoteChat>('POST', '/chats', input),
    listChanged: async (since) => (await call<{ chats: RemoteChat[] }>('GET', `/chats${since ? `?since=${encodeURIComponent(since)}` : ''}`)).chats,
    acquireLease: async (chatId, takeOver) => { await call('POST', `/chats/${chatId}/lease`, { device: deps.device, takeOver }); },
    releaseLease: async (chatId) => { await call('DELETE', `/chats/${chatId}/lease?device=${encodeURIComponent(deps.device)}`, undefined, undefined); },
    append: async (chatId, afterClientId, messages) => { await call('POST', `/chats/${chatId}/messages`, { device: deps.device, afterClientId, messages }); },
    messagesAfter: async (chatId, after) => (await call<{ messages: RemoteMessage[] }>('GET', `/chats/${chatId}/messages?after=${after}`)).messages,
    deleteChat: async (chatId) => { await call('DELETE', `/chats/${chatId}`, undefined, undefined); },
  };
}
