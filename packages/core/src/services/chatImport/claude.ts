import type { ImportedConversation, ImportedMessage } from '../../types/chatImport.js';
import { CHAT_IMPORT_LIMITS, clampMessageText, importedTitle, isoTime, limitConversation, mergeConsecutive } from './limits.js';

/**
 * Claude export ("conversations.json"): an array of conversations, each with `chat_messages`.
 * Older exports put the message in `text`; newer ones use a `content` array of typed blocks.
 * Anthropic publishes no schema, so fields are read defensively. Uploaded files themselves are
 * not part of the export, but text Claude extracted from them (and pasted text) is, and is kept.
 */

/** What Claude puts in `text` for blocks an older client could not show; it is not message text. */
const UNSUPPORTED_PLACEHOLDER = /This block is not supported on your current device yet\.?/g;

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
  const leaf = typeof raw.current_leaf_message_uuid === 'string' ? raw.current_leaf_message_uuid : undefined;
  const thread = visibleThread((raw.chat_messages as unknown[]).filter((value): value is ClaudeMessage => !!value && typeof value === 'object'), leaf);
  const messages = limitConversation(mergeConsecutive(thread.map(toMessage).filter((message): message is ImportedMessage => !!message)));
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
 * branches), follow the branch ending at `current_leaf_message_uuid` (the one the user last saw),
 * or else at the newest message; otherwise keep file order.
 */
function visibleThread(messages: ClaudeMessage[], leafId?: string): ClaudeMessage[] {
  const linked = messages.length > 0 && messages.every((message) => typeof message.uuid === 'string' && typeof message.parent_message_uuid === 'string');
  if (!linked) return messages;
  const byId = new Map(messages.map((message) => [message.uuid as string, message]));
  const thread: ClaudeMessage[] = [];
  const seen = new Set<string>();
  const leaf = (leafId && byId.get(leafId)) || newest(messages);
  for (let message: ClaudeMessage | undefined = leaf; message && !seen.has(message.uuid as string); message = byId.get(message.parent_message_uuid as string)) {
    seen.add(message.uuid as string);
    thread.push(message);
  }
  return thread.reverse();
}

function newest(messages: ClaudeMessage[]): ClaudeMessage | undefined {
  return messages.reduce<ClaudeMessage | undefined>((best, message) => (!best || String(message.created_at ?? '') >= String(best.created_at ?? '') ? message : best), undefined);
}

function toMessage(message: ClaudeMessage): ImportedMessage | null {
  const role = message.sender === 'human' ? 'user' : message.sender === 'assistant' ? 'assistant' : null;
  if (!role) return null;
  const fallback = typeof message.text === 'string' ? message.text.replace(UNSUPPORTED_PLACEHOLDER, '') : '';
  const parts = [blocksText(message.content) || fallback, attachmentText(message)];
  const text = clampMessageText(parts.filter((part) => part.trim()).join('\n\n'));
  if (!text) return null;
  return { role, text, createdAt: isoTime(message.created_at) };
}

/**
 * Visible blocks: text, and artifacts (code or documents Claude wrote, stored as an "artifacts"
 * tool call). Thinking, other tool calls and tool results were not part of the visible chat.
 */
function blocksText(content: unknown): string {
  if (!Array.isArray(content)) return '';
  return content
    .map((block) => {
      if (!block || typeof block !== 'object') return '';
      const value = block as { type?: unknown; text?: unknown; name?: unknown; input?: { title?: unknown; content?: unknown; language?: unknown } };
      if (value.type === 'text' && typeof value.text === 'string') return value.text.replace(UNSUPPORTED_PLACEHOLDER, '');
      if (value.type === 'tool_use' && value.name === 'artifacts' && typeof value.input?.content === 'string' && value.input.content.trim()) {
        const title = typeof value.input.title === 'string' && value.input.title.trim() ? value.input.title.trim() : 'Artifact';
        const language = typeof value.input.language === 'string' ? value.input.language.replace(/[^\w+-]/g, '') : '';
        return `Artifact: ${title}\n\n\`\`\`${language}\n${value.input.content}\n\`\`\``;
      }
      return '';
    })
    .filter((text) => text.trim())
    .join('\n\n');
}

/**
 * Pasted text and documents keep the text Claude extracted from them (cut to a limit); other
 * uploads, whose files the export does not include, are kept as their names.
 */
function attachmentText(message: ClaudeMessage): string {
  const items = [message.attachments, message.files].flatMap((list) => (Array.isArray(list) ? list : [])).slice(0, 20);
  const extracts: string[] = [];
  const names: string[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const { file_name: fileName, extracted_content: extracted } = item as { file_name?: unknown; extracted_content?: unknown };
    const name = typeof fileName === 'string' ? fileName.trim() : '';
    if (typeof extracted === 'string' && extracted.trim()) {
      const cut = extracted.length > CHAT_IMPORT_LIMITS.maxAttachmentChars ? `${extracted.slice(0, CHAT_IMPORT_LIMITS.maxAttachmentChars)}\n[shortened during import]` : extracted;
      extracts.push(`[${name ? `Attached: ${name}` : 'Pasted text'}]\n${cut.trim()}`);
    } else if (name) names.push(name);
  }
  if (names.length) extracts.push(`[Attached in Claude, not included: ${names.join(', ')}]`);
  return extracts.join('\n\n');
}
