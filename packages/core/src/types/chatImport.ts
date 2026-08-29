/**
 * Conversations imported from another assistant's data export (ChatGPT, Claude), reduced to
 * what FlexCrew can show and continue: the visible user and assistant turns of each chat.
 */

export const CHAT_IMPORT_SOURCES = ['chatgpt', 'claude'] as const;
export type ChatImportSource = (typeof CHAT_IMPORT_SOURCES)[number];

export interface ImportedMessage {
  role: 'user' | 'assistant';
  /** Plain text as shown in the original app. Never empty. */
  text: string;
  /** ISO timestamp, when the export has one. */
  createdAt?: string;
}

export interface ImportedConversation {
  source: ChatImportSource;
  /** The conversation's id in the source app; makes re-importing the same export idempotent. */
  sourceId: string;
  title: string;
  /** ISO timestamps. */
  createdAt: string;
  updatedAt: string;
  messages: ImportedMessage[];
}

/** What a parsed export contains, before anything is saved. */
export interface ParsedChatExport {
  source: ChatImportSource;
  conversations: ImportedConversation[];
  /** Conversations in the file that had no visible messages (skipped). */
  emptyConversations: number;
  /** Plain-language notes, for example that attachments are not included. */
  notes: string[];
}

/** Summary the user confirms before importing. Contains no message text. */
export interface ChatImportPreview {
  /** Opaque host token for the parsed export; the renderer never sends conversation content. */
  token: string;
  fileName: string;
  source: ChatImportSource;
  conversationCount: number;
  messageCount: number;
  /** Conversations already imported from this source earlier (they will be skipped). */
  alreadyImported: number;
  emptyConversations: number;
  /** Oldest and newest conversation dates (YYYY-MM-DD), when known. */
  firstDate: string | null;
  lastDate: string | null;
  /** A few titles so the user can recognise the export. */
  sampleTitles: string[];
  notes: string[];
}

export interface ChatImportResult {
  imported: number;
  skipped: number;
  /** Session name of the newest imported chat, to open it afterwards. */
  newestSession: string | null;
}
