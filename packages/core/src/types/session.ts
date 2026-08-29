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
  /** Pinned chats are listed first. */
  pinned?: boolean;
  /** Archived chats are hidden from the main list but kept (and searchable). */
  archived?: boolean;
}

/** Original metadata kept when a chat is imported from another app. */
export interface ImportedSessionMeta {
  title: string;
  /** ISO timestamps from the source app, so the chat sorts by when it really happened. */
  createdAt: string;
  updatedAt: string;
  /** Per-message ISO timestamps, aligned with the messages; missing entries use createdAt. */
  messageTimes?: Array<string | undefined>;
}

/** A chat whose message content matched a search, with a short excerpt around the match. */
export interface SessionSearchHit {
  name: string;
  snippet: string;
}