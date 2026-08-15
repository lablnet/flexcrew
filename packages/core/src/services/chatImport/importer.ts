import { createHash } from 'node:crypto';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import type { ChatImportPreview, ChatImportResult, ChatImportSource, ImportedConversation, ParsedChatExport } from '../../types/chatImport.js';
import type { SessionStorageProvider } from '../storage/types.js';

/** Chats imported into FlexCrew live in the Chat tab under this prefix. */
const IMPORTED_PREFIX = 'chat-import-';

/**
 * Stable FlexCrew session name for a conversation from another app. The same conversation always
 * gets the same name, so importing an export twice (or a newer export) never duplicates a chat.
 * The source id is hashed so the name carries no account data and stays a safe storage key.
 */
export function importedSessionName(source: ChatImportSource, sourceId: string): string {
  const digest = createHash('sha256').update(`${source}\0${sourceId}`).digest('hex').slice(0, 24);
  return `${IMPORTED_PREFIX}${source}-${digest}`;
}

/** The app a chat was imported from, or null for chats started in FlexCrew. */
export function importedSourceOf(sessionName: string): ChatImportSource | null {
  if (!sessionName.startsWith(IMPORTED_PREFIX)) return null;
  const source = sessionName.slice(IMPORTED_PREFIX.length).split('-')[0];
  return source === 'chatgpt' || source === 'claude' ? source : null;
}

/**
 * The conversation as FlexCrew history: plain user and assistant messages, nothing executable.
 * Ids are stable (derived from the session name and position) so message editing and versions
 * work on imported chats without new ids being made up on every load.
 */
export function toSessionMessages(conversation: ImportedConversation, sessionName: string): BaseMessage[] {
  return conversation.messages.map((message, index) => {
    const fields = { content: message.text, id: `${sessionName}:${index}` };
    return message.role === 'user' ? new HumanMessage(fields) : new AIMessage(fields);
  });
}

type ImportStore = Pick<SessionStorageProvider, 'importSession' | 'hasSession'>;

/** Conversations handled between pauses, so a large import never blocks the app for long. */
const BATCH_SIZE = 25;

/** Let other work (rendering, a running chat) run between batches. */
const pause = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Throws a readable error when the storage backend cannot import; call before reading any file. */
export function assertCanImport(store: ImportStore): void {
  requireImportStore(store);
}

function requireImportStore(store: ImportStore): Required<ImportStore> {
  if (!store.importSession || !store.hasSession) throw new Error('This chat history storage cannot import chats.');
  return store as Required<ImportStore>;
}

/** What the user is about to import; contains counts and a few titles, never message text. */
export async function buildChatImportPreview(parsed: ParsedChatExport, fileName: string, token: string, store: ImportStore): Promise<ChatImportPreview> {
  const sessions = requireImportStore(store);
  let alreadyImported = 0;
  for (const [index, conversation] of parsed.conversations.entries()) {
    if (index && index % (BATCH_SIZE * 20) === 0) await pause();
    if (await sessions.hasSession(importedSessionName(conversation.source, conversation.sourceId))) alreadyImported++;
  }
  const dates = parsed.conversations.map((conversation) => conversation.createdAt.slice(0, 10)).sort();
  return {
    token,
    fileName,
    source: parsed.source,
    conversationCount: parsed.conversations.length,
    messageCount: parsed.conversations.reduce((sum, conversation) => sum + conversation.messages.length, 0),
    alreadyImported,
    emptyConversations: parsed.emptyConversations,
    firstDate: dates[0] ?? null,
    lastDate: dates.at(-1) ?? null,
    // Newest first: those are the chats the user is most likely to recognise.
    sampleTitles: [...parsed.conversations].reverse().slice(0, 5).map((conversation) => conversation.title),
    notes: parsed.notes,
  };
}

/**
 * Save every conversation not imported before. Each chat is written in its own transaction, so
 * a failure part-way keeps the chats already saved and a retry picks up the rest.
 */
export async function importChatExport(parsed: ParsedChatExport, store: ImportStore): Promise<ChatImportResult> {
  const sessions = requireImportStore(store);
  let imported = 0;
  let skipped = 0;
  let newest: { name: string; updatedAt: string } | null = null;
  for (const [index, conversation] of parsed.conversations.entries()) {
    if (index && index % BATCH_SIZE === 0) await pause();
    const name = importedSessionName(conversation.source, conversation.sourceId);
    const saved = await sessions.importSession(name, toSessionMessages(conversation, name), {
      title: conversation.title,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      messageTimes: conversation.messages.map((message) => message.createdAt),
    });
    if (!saved) {
      skipped++;
      continue;
    }
    imported++;
    if (!newest || conversation.updatedAt > newest.updatedAt) newest = { name, updatedAt: conversation.updatedAt };
  }
  return { imported, skipped, newestSession: newest?.name ?? null };
}
