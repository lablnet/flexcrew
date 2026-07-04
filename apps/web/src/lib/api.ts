import { env } from './env.js';
import type { Chat, ChatMessage, ExecResult, FileListing, ProviderId, ProviderKeyView, Workspace } from './types.js';

/** A failed API call. `message` is safe to show to the user. */
export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export type TokenProvider = () => Promise<string | null>;

/** Thin typed wrapper over the FlexCrew server API. Holds no state besides how to obtain a token. */
export class ApiClient {
  constructor(private readonly getToken: TokenProvider, private readonly baseUrl: string = env.apiUrl) {}

  async request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const response = await this.fetch(method, path, body, signal);
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  /** Raw authenticated fetch (used for the SSE stream). Throws `ApiRequestError` on non-2xx. */
  async fetch(method: string, path: string, body?: unknown, signal?: AbortSignal, headers: Record<string, string> = {}): Promise<Response> {
    const token = await this.getToken();
    if (!token) throw new ApiRequestError('You are signed out. Please sign in again.', 401, 'unauthorized');
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        signal,
        headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiRequestError('Cannot reach the FlexCrew server. Check your connection.', 0, 'network');
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { error?: { message?: string; code?: string } } | null;
      throw new ApiRequestError(payload?.error?.message ?? `Request failed (${response.status})`, response.status, payload?.error?.code);
    }
    return response;
  }

  // Account
  me = () => this.request<{ id: string; email: string | null; displayName: string | null }>('GET', '/api/auth/me');
  updateProfile = (displayName: string | null) => this.request<{ displayName: string | null }>('PATCH', '/api/auth/me', { displayName });
  exportData = async (): Promise<Blob> => (await this.fetch('GET', '/api/auth/me/export')).blob();
  deleteAccount = (confirmEmail: string) => this.request<void>('POST', '/api/auth/me/delete', { confirmEmail });

  // Attachments
  uploadAttachment = (input: { name: string; data: string }) =>
    this.request<{ id: string; name: string; kind: 'image' | 'file'; mime: string; size: number }>('POST', '/api/attachments', input);
  deleteAttachment = (id: string) => this.request<void>('DELETE', `/api/attachments/${id}`);
  attachmentBlob = async (id: string): Promise<Blob> => (await this.fetch('GET', `/api/attachments/${id}`)).blob();

  // Chats
  listChats = (options: { archived?: boolean; q?: string } = {}) =>
    this.request<{ chats: Chat[] }>('GET', `/api/chats?archived=${options.archived ?? false}${options.q ? `&q=${encodeURIComponent(options.q)}` : ''}`).then((r) => r.chats);
  createChat = (input: { title?: string; model?: string | null; workspaceId?: string | null }) => this.request<Chat>('POST', '/api/chats', input);
  getChat = (id: string) => this.request<{ chat: Chat; messages: ChatMessage[] }>('GET', `/api/chats/${id}`);
  updateChat = (id: string, patch: Partial<Pick<Chat, 'title' | 'pinned' | 'archived' | 'model' | 'workspaceId'>>) => this.request<Chat>('PATCH', `/api/chats/${id}`, patch);
  deleteChat = (id: string) => this.request<void>('DELETE', `/api/chats/${id}`);

  // Runs
  startRun = (chatId: string, input: { message: string; model?: string; editMessageId?: string; attachmentIds?: string[] }) =>
    this.request<{ runId: string; userMessage: ChatMessage }>('POST', `/api/chats/${chatId}/runs`, input);
  selectVersion = (chatId: string, forkId: string, index: number) =>
    this.request<{ messages: ChatMessage[] }>('POST', `/api/chats/${chatId}/versions`, { forkId, index }).then((r) => r.messages);
  activeRun = (chatId: string) => this.request<{ runId: string | null }>('GET', `/api/chats/${chatId}/runs/active`).then((r) => r.runId);
  cancelRun = (runId: string) => this.request<void>('POST', `/api/runs/${runId}/cancel`);
  runEvents = (runId: string, after: number, signal: AbortSignal) =>
    this.fetch('GET', `/api/runs/${runId}/events?after=${after}`, undefined, signal, { accept: 'text/event-stream' });

  // Provider keys
  listKeys = () => this.request<{ keys: ProviderKeyView[] }>('GET', '/api/provider-keys').then((r) => r.keys);
  saveKey = (provider: ProviderId, input: { apiKey?: string; baseUrl?: string }) => this.request<void>('PUT', `/api/provider-keys/${provider}`, input);
  deleteKey = (provider: ProviderId) => this.request<void>('DELETE', `/api/provider-keys/${provider}`);

  // Workspaces
  listWorkspaces = () => this.request<{ workspaces: Workspace[] }>('GET', '/api/workspaces').then((r) => r.workspaces);
  createWorkspace = (name: string) => this.request<Workspace>('POST', '/api/workspaces', { name });
  renameWorkspace = (id: string, name: string) => this.request<Workspace>('PATCH', `/api/workspaces/${id}`, { name });
  deleteWorkspace = (id: string) => this.request<void>('DELETE', `/api/workspaces/${id}`);
  listFiles = (id: string) => this.request<FileListing>('GET', `/api/workspaces/${id}/files`);
  readFile = (id: string, path: string) => this.request<{ path: string; content: string; size: number }>('GET', `/api/workspaces/${id}/file?path=${encodeURIComponent(path)}`);
  writeFile = (id: string, path: string, content: string) => this.request<{ path: string; size: number }>('PUT', `/api/workspaces/${id}/file?path=${encodeURIComponent(path)}`, { content });
  deleteFile = (id: string, path: string) => this.request<void>('DELETE', `/api/workspaces/${id}/file?path=${encodeURIComponent(path)}`);
  exec = (id: string, command: string) => this.request<ExecResult>('POST', `/api/workspaces/${id}/exec`, { command });
}
