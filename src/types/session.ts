export interface SerializedMessage {
  type: string;
  content: unknown;
  name?: string;
  tool_calls?: unknown;
  tool_call_id?: string;
  additional_kwargs?: Record<string, unknown>;
}

export interface SessionMeta {
  name: string;
  updatedAt: string;
  messageCount: number;
}