import type { ImportedConversation, ImportedMessage } from '../../types/chatImport.js';
import { clampMessageText, CHAT_IMPORT_LIMITS, importedTitle, isoTime, mergeConsecutive } from './limits.js';

/**
 * Claude export ("conversations.json"): an array of conversations, each with `chat_messages`.
 * Older exports put the message in `text`; newer ones use a `content` array of typed blocks.
 * Anthropic publishes no schema, so fields are read defensively. Uploaded files are not part
 * of the export, so attachments are kept only as their names.
 */

interface ClaudeMessage {
  uuid?: unknown;
  parent_message_uuid?: unknown;
  sender?: unknown;
  text?: unknown;
  content?: unknown;
  created_at?: unknown;
  attachments?: unknown;
  files?: unknown;
}

export function isClaudeConversation(value: unknown): boolean {
  return !!value && typeof value === 'object' && Array.isArray((value as { chat_messages?: unknown }).chat_messages);
}

export function parseClaudeConversation(raw: Record<string, unknown>, fallbackTime: string): ImportedConversation | null {
  const id = typeof raw.uuid === 'string' ? raw.uuid : '';
  if (!id) return null;
  const thread = visibleThread((raw.chat_messages as unknown[]).filter((value): value is ClaudeMessage => !!value && typeof value === 'object'));
  const messages = mergeConsecutive(thread.map(toMessage).filter((message): message is ImportedMessage => !!message))
    .slice(-CHAT_IMPORT_LIMITS.maxMessagesPerConversation);
  if (!messages.length) return null;
  const createdAt = isoTime(raw.created_at) ?? messages[0].createdAt ?? fallbackTime;
  return {
    source: 'claude',
    sourceId: id,
    title: importedTitle(raw.name, messages.find((message) => message.role === 'user')?.text),
    createdAt,
    updatedAt: isoTime(raw.updated_at) ?? messages.at(-1)?.createdAt ?? createdAt,
    messages,
  };
}

/**
 * Messages in order. When every message names its parent (edited or retried messages create
 * branches), follow the branch that ends with the newest message; otherwise keep file order.
 */
function visibleThread(messages: ClaudeMessage[]): ClaudeMessage[] {
  const linked = messages.length > 0 && messages.every((message) => typeof message.uuid === 'string' && typeof message.parent_message_uuid === 'string');
  if (!linked) return messages;
  const byId = new Map(messages.map((message) => [message.uuid as string, message]));
  const thread: ClaudeMessage[] = [];
  const seen = new Set<string>();
  for (let message: ClaudeMessage | undefined = messages.at(-1); message && !seen.has(message.uuid as string); message = byId.get(message.parent_message_uuid as string)) {
    seen.add(message.uuid as string);
    thread.push(message);
  }
  return thread.reverse();
}

function toMessage(message: ClaudeMessage): ImportedMessage | null {
  const role = message.sender === 'human' ? 'user' : message.sender === 'assistant' ? 'assistant' : null;
  if (!role) return null;
  const parts = [blocksText(message.content) || (typeof message.text === 'string' ? message.text : ''), attachmentNames(message)];
  const text = clampMessageText(parts.filter(Boolean).join('\n\n'));
  if (!text) return null;
  return { role, text, createdAt: isoTime(message.created_at) };
}

/** Text blocks only; thinking, tool calls and tool results were not part of the visible chat. */
function blocksText(content: unknown): string {
  if (!Array.isArray(content)) return '';
  return content
    .map((block) => (block && typeof block === 'object' && (block as { type?: unknown }).type === 'text' && typeof (block as { text?: unknown }).text === 'string' ? (block as { text: string }).text : ''))
    .filter(Boolean)
    .join('\n\n');
}

function attachmentNames(message: ClaudeMessage): string {
  const names = [message.attachments, message.files]
    .flatMap((list) => (Array.isArray(list) ? list : []))
    .map((item) => (item && typeof item === 'object' && typeof (item as { file_name?: unknown }).file_name === 'string' ? (item as { file_name: string }).file_name.trim() : ''))
    .filter(Boolean)
    .slice(0, 20);
  return names.length ? `[Attached in Claude, not included: ${names.join(', ')}]` : '';
}
