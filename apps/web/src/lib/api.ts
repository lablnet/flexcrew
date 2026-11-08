import { env } from './env.js';
import type {
  Chat, ChatMessage, ConnectorRecord, DatasetRecord, OAuthConfigInput, DesignNode, DesignRecord, DiagramRecord, ExecResult,
  FileListing, HoldingRecord, MemoryRecord, ProjectRecord, ProviderId, ProviderKeyView, RaceResultItem,
  PullRequestStatus, ScheduleRecord, SkillRecord, TemplateInput, TemplateRecord, UserPreferences, Workspace,
} from './types.js';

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
  forkChat = (id: string, messageId: string) => this.request<Chat>('POST', `/api/chats/${id}/fork`, { messageId });
  chatShare = (id: string) => this.request<{ share: { token: string } | null }>('GET', `/api/chats/${id}/share`);
  shareChat = (id: string) => this.request<{ token: string }>('POST', `/api/chats/${id}/share`);
  unshareChat = (id: string) => this.request<void>('DELETE', `/api/chats/${id}/share`);
  importChats = (conversations: Array<{ title: string; messages: Array<{ role: 'user' | 'assistant'; content: string }> }>) =>
    this.request<{ imported: number; chats: Chat[] }>('POST', '/api/chats/import', { conversations });

  // Runs
  startRun = (chatId: string, input: { message: string; model?: string; editMessageId?: string; attachmentIds?: string[]; mode?: 'chat' | 'code' | 'cowork'; plan?: boolean }) =>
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

  // Diagrams
  listDiagrams = () => this.request<{ diagrams: DiagramRecord[] }>('GET', '/api/diagrams').then((r) => r.diagrams);
  createDiagram = (input: { title: string; source: string }) => this.request<DiagramRecord>('POST', '/api/diagrams', input);
  updateDiagram = (id: string, patch: { title?: string; source?: string }) => this.request<DiagramRecord>('PATCH', `/api/diagrams/${id}`, patch);
  deleteDiagram = (id: string) => this.request<void>('DELETE', `/api/diagrams/${id}`);

  // Designs
  listDesigns = () => this.request<{ designs: DesignRecord[] }>('GET', '/api/designs').then((r) => r.designs);
  createDesign = (input: { title: string; nodes: DesignNode[] }) => this.request<DesignRecord>('POST', '/api/designs', input);
  updateDesign = (id: string, patch: { title?: string; nodes?: DesignNode[] }) => this.request<DesignRecord>('PATCH', `/api/designs/${id}`, patch);
  deleteDesign = (id: string) => this.request<void>('DELETE', `/api/designs/${id}`);

  // DataHub datasets
  listDatasets = () => this.request<{ datasets: DatasetRecord[] }>('GET', '/api/datasets').then((r) => r.datasets);
  createDataset = (input: { name: string; description: string; columns: string[]; rows: Array<Record<string, string>> }) =>
    this.request<DatasetRecord>('POST', '/api/datasets', input);
  deleteDataset = (id: string) => this.request<void>('DELETE', `/api/datasets/${id}`);

  // Finance
  listHoldings = () => this.request<{ holdings: HoldingRecord[] }>('GET', '/api/finance/holdings').then((r) => r.holdings);
  createHolding = (input: { symbol: string; shares: number; avgCost: number; price: number; currency: string }) =>
    this.request<HoldingRecord>('POST', '/api/finance/holdings', input);
  deleteHolding = (id: string) => this.request<void>('DELETE', `/api/finance/holdings/${id}`);
  authorizeDesktop = (challenge: string) => this.request<{ code: string }>('POST', '/api/desktop-auth/authorize', { challenge });
  githubToken = () => this.request<{ connected: boolean; last4: string | null }>('GET', '/api/integrations/github');
  saveGithubToken = (token: string) => this.request<{ connected: boolean; last4: string | null }>('PUT', '/api/integrations/github', { token });
  removeGithubToken = () => this.request<void>('DELETE', '/api/integrations/github');
  githubPull = (repo: string, branch: string) => this.request<{ pull: PullRequestStatus | null }>('GET', `/api/integrations/github/pull?repo=${encodeURIComponent(repo)}&branch=${encodeURIComponent(branch)}`).then((r) => r.pull);
  listTemplates = () => this.request<{ templates: TemplateRecord[] }>('GET', '/api/datasets/templates').then((r) => r.templates);
  createTemplate = (input: TemplateInput) => this.request<TemplateRecord>('POST', '/api/datasets/templates', input);
  deleteTemplate = (id: string) => this.request<void>('DELETE', `/api/datasets/templates/${id}`);
  runTemplate = (id: string) => this.request<{ status: 'ok' | 'empty' | 'failed'; message: string; datasetId?: string }>('POST', `/api/datasets/templates/${id}/run`);
  financeHistory = (symbol: string, days = 260) => this.request<{ symbol: string; candles: Array<{ date: string; close: number }> }>('GET', `/api/finance/history?symbol=${encodeURIComponent(symbol)}&days=${days}`);
  refreshPrices = () => this.request<{ holdings: HoldingRecord[]; missing: string[] }>('POST', '/api/finance/holdings/refresh-prices');
  getFxRates = (base: 'USD' | 'EUR' | 'GBP') =>
    this.request<{ base: string; date: string | null; rates: Record<string, number> }>('GET', `/api/finance/fx?base=${base}`);

  // Schedules
  listSchedules = () => this.request<{ schedules: ScheduleRecord[] }>('GET', '/api/schedules').then((r) => r.schedules);
  createSchedule = (input: { name: string; cron: string; prompt: string; webhookUrl: string; model?: string }) =>
    this.request<ScheduleRecord>('POST', '/api/schedules', input);
  updateSchedule = (id: string, patch: { enabled?: boolean; name?: string; cron?: string; prompt?: string; webhookUrl?: string; model?: string }) =>
    this.request<ScheduleRecord>('PATCH', `/api/schedules/${id}`, patch);
  runSchedule = (id: string) =>
    this.request<{ schedule: ScheduleRecord; status?: string; output?: string; webhookStatus: number | null }>('POST', `/api/schedules/${id}/run`);
  listScheduleRuns = (id: string) =>
    this.request<{ runs: Array<{ id: string; status: string; output: string; webhookStatus: number | null; startedAt: string; finishedAt: string }> }>('GET', `/api/schedules/${id}/runs`).then((r) => r.runs);
  deleteSchedule = (id: string) => this.request<void>('DELETE', `/api/schedules/${id}`);

  // Connectors
  saveConnectorOAuth = (id: string, input: OAuthConfigInput) => this.request<ConnectorRecord>('PUT', `/api/connectors/${id}/oauth`, input);
  discoverConnectorOAuth = (id: string, redirectUri: string) => this.request<{ registered: true; connector: ConnectorRecord } | { registered: false; authUrl: string; tokenUrl: string; scope?: string }>('POST', `/api/connectors/${id}/oauth/discover`, { redirectUri });
  startConnectorOAuth = (id: string, redirectUri: string) => this.request<{ url: string }>('POST', `/api/connectors/${id}/oauth/start`, { redirectUri });
  finishConnectorOAuth = (code: string, state: string) => this.request<{ connectorId: string }>('POST', '/api/connectors/oauth/callback', { code, state });
  disconnectConnectorOAuth = (id: string) => this.request<void>('DELETE', `/api/connectors/${id}/oauth`);
  listConnectors = () => this.request<{ connectors: ConnectorRecord[] }>('GET', '/api/connectors').then((r) => r.connectors);
  createConnector = (input: { name: string; transport: 'http' | 'sse'; url: string; secret?: string }) =>
    this.request<ConnectorRecord>('POST', '/api/connectors', input);
  updateConnector = (id: string, patch: { enabled?: boolean; name?: string; secret?: string | null }) =>
    this.request<ConnectorRecord>('PATCH', `/api/connectors/${id}`, patch);
  testConnector = (id: string) =>
    this.request<{ ok: boolean; status: number; tools: Array<{ name: string; description?: string }> }>('POST', `/api/connectors/${id}/test`);
  deleteConnector = (id: string) => this.request<void>('DELETE', `/api/connectors/${id}`);

  // Skills
  listSkills = () => this.request<{ skills: SkillRecord[] }>('GET', '/api/skills').then((r) => r.skills);
  createSkill = (input: { name: string; description: string; instructions: string }) =>
    this.request<SkillRecord>('POST', '/api/skills', input);
  updateSkill = (id: string, patch: { enabled?: boolean; description?: string; instructions?: string }) =>
    this.request<SkillRecord>('PATCH', `/api/skills/${id}`, patch);
  deleteSkill = (id: string) => this.request<void>('DELETE', `/api/skills/${id}`);

  // Voice
  createRealtimeSession = (input: { model?: string; voice?: string; instructions?: string } = {}) =>
    this.request<{ clientSecret: string; expiresAt: number | null; model: string; voice: string }>('POST', '/api/voice/realtime-session', input);
  transcribeAudio = (mime: string, data: string) =>
    this.request<{ text: string }>('POST', '/api/voice/transcribe', { mime, data });
  synthesizeSpeech = (text: string, voice = 'alloy') =>
    this.request<{ mime: string; data: string }>('POST', '/api/voice/synthesize', { text, voice });

  // Memories
  listMemories = () => this.request<{ memories: MemoryRecord[] }>('GET', '/api/memories').then((r) => r.memories);
  createMemory = (content: string, scope: 'global' | 'workspace' = 'global') =>
    this.request<MemoryRecord>('POST', '/api/memories', { content, scope });
  deleteMemory = (id: string) => this.request<void>('DELETE', `/api/memories/${id}`);

  // Agent Preferences
  usageToday = () => this.request<{ input: number; output: number; total: number; limit: number }>('GET', '/api/usage/today');
  approvalRules = () => this.request<{ tools: string[] }>('GET', '/api/preferences/approval-rules');
  removeApprovalRule = (tool: string) => this.request<void>('DELETE', `/api/preferences/approval-rules/${encodeURIComponent(tool)}`);
  getPreferences = () => this.request<UserPreferences>('GET', '/api/preferences');
  savePreferences = (patch: Partial<UserPreferences>) => this.request<UserPreferences>('PUT', '/api/preferences', patch);

  // Cowork Projects
  listProjects = () => this.request<{ projects: ProjectRecord[] }>('GET', '/api/projects').then((r) => r.projects);
  createProject = (input: { name: string; description: string; instructions: string }) =>
    this.request<ProjectRecord>('POST', '/api/projects', input);
  updateProject = (id: string, patch: { name?: string; description?: string; instructions?: string }) =>
    this.request<ProjectRecord>('PATCH', `/api/projects/${id}`, patch);
  deleteProject = (id: string) => this.request<void>('DELETE', `/api/projects/${id}`);

  // Quick (Side Chat / Private Mode / Race)
  quickChat = (input: { model: string; message: string; system?: string }) =>
    this.request<{ text: string; durationMs: number }>('POST', '/api/quick/chat', input);
  summarizeCall = (chatId: string, transcript: Array<{ role: 'user' | 'assistant'; text: string }>, model?: string) =>
    this.request<{ message: unknown }>('POST', `/api/chats/${chatId}/call-summary`, { transcript, ...(model ? { model } : {}) });
  getWakeUp = (chatId: string) => this.request<{ wakeUp: { id: string; note: string; dueAt: string } | null }>('GET', `/api/chats/${chatId}/wakeup`).then((r) => r.wakeUp);
  cancelWakeUp = (chatId: string) => this.request<void>('DELETE', `/api/chats/${chatId}/wakeup`);
  steerRun = (runId: string, text: string) => this.request<void>('POST', `/api/runs/${runId}/steer`, { text });
  answerInteraction = (runId: string, interactionId: string, answer: string) =>
    this.request<void>('POST', `/api/runs/${runId}/interactions/${interactionId}`, { answer });
  compactChat = (chatId: string, model?: string) =>
    this.request<{ message: unknown }>('POST', `/api/chats/${chatId}/compact`, model ? { model } : {});
  studioAgent = (input: { mode: 'design' | 'diagram' | 'datahub' | 'finance'; model: string; message: string }) =>
    this.request<{ text: string; steps: string[] }>('POST', '/api/quick/studio', input);
  quickRace = (input: { prompt: string; models: string[] }) =>
    this.request<{ results: RaceResultItem[] }>('POST', '/api/quick/race', input).then((r) => r.results);
}

export interface SharedChat { title: string; sharedAt: string; messages: ChatMessage[] }

/** The anonymous read of a shared chat: no token, no session. */
export async function fetchSharedChat(token: string, baseUrl: string = env.apiUrl): Promise<SharedChat> {
  const response = await fetch(`${baseUrl}/api/shared/${encodeURIComponent(token)}`);
  if (response.status === 404) throw new ApiRequestError('This link does not exist or was turned off.', 404, 'not_found');
  if (!response.ok) throw new ApiRequestError(`Request failed (${response.status})`, response.status);
  return (await response.json()) as SharedChat;
}
