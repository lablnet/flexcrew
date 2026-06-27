export interface SerializedMessage {
  type: string;
  content: unknown;
  name?: string;
  tool_calls?: unknown;
  tool_call_id?: string;
  additional_kwargs?: Record<string, unknown>;
}

export interface SessionMeta {
  /** Stable identity (storage key, mode prefix). Never changes. */
  name: string;
  /** Optional user-chosen display title; falls back to a name-derived title when absent. */
  title?: string | null;
  updatedAt: string;
  messageCount: number;
}