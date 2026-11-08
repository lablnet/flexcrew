import type { ChatMessage } from '@flexcrew/ui';

export type { ChatMessage };

export type ProviderId = 'openai' | 'anthropic' | 'google' | 'ollama' | 'compatible';

export interface Chat {
  id: string;
  title: string;
  model: string | null;
  workspaceId: string | null;
  pinned: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string | null;
  origin?: 'web' | 'desktop';
  /** The device working in this chat right now, else null. */
  leaseOwner?: string | null;
  snippet?: string;
}

export interface ProviderKeyView {
  provider: ProviderId;
  last4: string | null;
  baseUrl: string | null;
  hasKey: boolean;
  updatedAt: string;
}

export interface Workspace {
  id: string;
  name: string;
  quotaBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceFile { path: string; size: number; modifiedAt: string }
export interface FileListing { files: WorkspaceFile[]; usedBytes: number; quotaBytes: number }
export interface ExecResult { exitCode: number | null; stdout: string; stderr: string; timedOut: boolean; truncated: boolean; changed: string[]; removed: string[] }

export interface DiagramRecord { id: string; title: string; source: string; createdAt: string; updatedAt: string }
export type DesignAnimation = 'none' | 'fade' | 'slide-up' | 'pop' | 'pulse';
export type DesignNodeKind = 'frame' | 'card' | 'button' | 'text';
export interface DesignNode { id: string; name: string; kind: DesignNodeKind; x: number; y: number; width: number; height: number; fill: string; textColor: string; label: string; radius: number; link?: string; animation?: DesignAnimation }
export interface DesignRecord { id: string; title: string; nodes: DesignNode[]; createdAt: string; updatedAt: string }
export interface PullRequestStatus { number: number; title: string; url: string; state: 'open' | 'closed' | 'merged'; draft: boolean; mergeState: string; checks: { total: number; passed: number; failed: number; running: number } }
export interface TemplateField { name: string; selector: string; attr?: string }
export interface TemplateRecord { id: string; name: string; url: string; rowSelector: string; fields: TemplateField[]; intervalHours: number | null; nextRunAt: string | null; lastRunAt: string | null; lastStatus: string | null }
export interface TemplateInput { name: string; url: string; rowSelector: string; fields: TemplateField[]; intervalHours: number | null }
export interface DatasetRecord { id: string; name: string; description: string; columns: string[]; rows: Array<Record<string, string>>; createdAt: string; updatedAt: string }
export interface HoldingRecord { id: string; symbol: string; shares: number; avgCost: number; price: number; currency: string; createdAt: string; updatedAt: string }
export interface ScheduleRecord { id: string; name: string; cron: string; prompt: string; webhookUrl: string; model: string; enabled: boolean; lastRunAt: string | null; createdAt: string; updatedAt: string }
export interface ConnectorRecord { id: string; name: string; transport: 'http' | 'sse'; url: string; hasSecret: boolean; oauth: 'none' | 'configured' | 'connected'; enabled: boolean; createdAt: string; updatedAt: string }
export interface SkillRecord { id: string; name: string; description: string; instructions: string; enabled: boolean; createdAt: string; updatedAt: string }
export interface MemoryRecord { id: string; content: string; scope: 'global' | 'workspace'; createdAt: string; updatedAt: string }
export interface UserPreferences { systemPrompt: string; maxSteps: number; privateModeDefault: boolean; autoTitleEnabled: boolean; approvalMode: 'ask' | 'smart' | 'auto' }
export interface ProjectRecord { id: string; name: string; description: string; instructions: string; createdAt: string; updatedAt: string }
export interface RaceResultItem { model: string; text: string; durationMs: number; error: string | null }

/** Events a run streams (see the server's RunManager). */
export type RunEvent =
  | { id: number; type: 'delta'; data: { text: string } }
  | { id: number; type: 'message'; data: ChatMessage }
  | { id: number; type: 'title'; data: { title: string } }
  | { id: number; type: 'done'; data: { status: 'completed' | 'cancelled' } }
  | { id: number; type: 'error'; data: { message: string } }
  | { id: number; type: 'interaction'; data: Interaction & { resolved?: boolean } };

/** An approval or question a run is waiting for the user to answer. */
export interface Interaction { id: string; kind: 'approval' | 'question'; title: string; details?: string; options?: string[]; allowAlways?: boolean }

export interface OAuthConfigInput { authUrl: string; tokenUrl: string; clientId: string; clientSecret?: string; scope?: string }
