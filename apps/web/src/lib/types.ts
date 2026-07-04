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

/** Events a run streams (see the server's RunManager). */
export type RunEvent =
  | { id: number; type: 'delta'; data: { text: string } }
  | { id: number; type: 'message'; data: ChatMessage }
  | { id: number; type: 'title'; data: { title: string } }
  | { id: number; type: 'done'; data: { status: 'completed' | 'cancelled' } }
  | { id: number; type: 'error'; data: { message: string } };
