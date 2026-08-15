import type { ImportedConversation, ImportedMessage } from '../../types/chatImport.js';
import { clampMessageText, importedTitle, isoTime, limitConversation, mergeConsecutive } from './limits.js';

/**
 * ChatGPT export ("conversations.json" or "conversations-NNN.json"): an array of conversations.
 * Each stores its messages as a tree in `mapping` (edits and regenerated answers are branches),
 * with `current_node` pointing at the leaf the user last saw. OpenAI publishes no schema, so
 * every field is read defensively and anything unexpected is skipped, never trusted.
 */

interface ChatGptNode {
  parent?: unknown;
  children?: unknown;
  message?: {
    author?: { role?: unknown };
    content?: { content_type?: unknown; parts?: unknown };
    create_time?: unknown;
    metadata?: Record<string, unknown>;
    recipient?: unknown;
    weight?: unknown;
    channel?: unknown;
  } | null;
}

/** Content the user saw as chat text. Tool calls, browsing, code runs and reasoning are left out. */
const VISIBLE_CONTENT = new Set(['text', 'multimodal_text']);
/** Assistant channels that are internal working, not the answer. */
const HIDDEN_CHANNELS = new Set(['analysis', 'commentary']);
/** Canvas documents are written by a tool call; the reply itself often only says "see canvas". */
const CANVAS_CREATE = 'canmore.create_textdoc';

/**
 * Web-search answers carry citation markers the ChatGPT app renders as source chips: private-use
 * characters around "cite…turn0search3", and the older "【13†source】". They are not readable text.
 */
const CITATION_MARKERS = [/\ue200[^\ue201]*\ue201/g, /【\d+(?::\d+)?†[^】]*】/g, /[\ue200-\ue2ff]/g];

export function isChatGptConversation(value: unknown): boolean {
  return !!value && typeof value === 'object' && 'mapping' in value && typeof (value as { mapping: unknown }).mapping === 'object';
}

/** One ChatGPT conversation as its visible thread, or null when it has no visible messages. */
export function parseChatGptConversation(raw: Record<string, unknown>, fallbackTime: string): ImportedConversation | null {
  const mapping = raw.mapping && typeof raw.mapping === 'object' ? (raw.mapping as Record<string, ChatGptNode>) : {};
  const thread = visibleThread(mapping, typeof raw.current_node === 'string' ? raw.current_node : undefined);
  const messages = limitConversation(mergeConsecutive(thread.map(toMessage).filter((message): message is ImportedMessage => !!message)));
  if (!messages.length) return null;
  const id = typeof raw.conversation_id === 'string' && raw.conversation_id ? raw.conversation_id : typeof raw.id === 'string' ? raw.id : '';
  if (!id) return null;
  const createdAt = isoTime(raw.create_time) ?? messages[0].createdAt ?? fallbackTime;
  return {
    source: 'chatgpt',
    sourceId: id,
    title: importedTitle(raw.title, messages.find((message) => message.role === 'user')?.text),
    createdAt,
    updatedAt: isoTime(raw.update_time) ?? messages.at(-1)?.createdAt ?? createdAt,
    messages,
  };
}

/**
 * The branch the user last saw: walk `parent` links from `current_node` back to the root.
 * When `current_node` is missing or broken, the most recent leaf is used instead.
 */
function visibleThread(mapping: Record<string, ChatGptNode>, currentNode: string | undefined): ChatGptNode[] {
  const start = currentNode && mapping[currentNode] ? currentNode : latestLeaf(mapping);
  const path: ChatGptNode[] = [];
  const seen = new Set<string>();
  for (let id = start; id && mapping[id] && !seen.has(id); ) {
    seen.add(id);
    path.push(mapping[id]);
    const parent = mapping[id].parent;
    id = typeof parent === 'string' ? parent : undefined;
  }
  return path.reverse();
}

function latestLeaf(mapping: Record<string, ChatGptNode>): string | undefined {
  let best: { id: string; time: number } | undefined;
  for (const [id, node] of Object.entries(mapping)) {
    if (Array.isArray(node?.children) && node.children.length) continue;
    const time = typeof node?.message?.create_time === 'number' ? node.message.create_time : 0;
    if (!best || time >= best.time) best = { id, time };
  }
  return best?.id;
}

function toMessage(node: ChatGptNode): ImportedMessage | null {
  const message = node?.message;
  if (!message) return null;
  const role = message.author?.role;
  if (role !== 'user' && role !== 'assistant') return null;
  if (message.metadata?.is_visually_hidden_from_conversation === true || message.weight === 0) return null;
  if (role === 'assistant' && message.recipient === CANVAS_CREATE) return canvasMessage(message);
  if (typeof message.recipient === 'string' && message.recipient !== 'all') return null;
  if (typeof message.channel === 'string' && HIDDEN_CHANNELS.has(message.channel)) return null;
  const type = message.content?.content_type;
  if (typeof type !== 'string' || !VISIBLE_CONTENT.has(type)) return null;
  const text = clampMessageText(stripCitations(partsText(message.content?.parts)));
  if (!text) return null;
  return { role, text, createdAt: isoTime(message.create_time) };
}

function stripCitations(text: string): string {
  return CITATION_MARKERS.reduce((value, pattern) => value.replace(pattern, ''), text);
}

/** A canvas document the assistant created, kept as a titled block so the chat still makes sense. */
function canvasMessage(message: NonNullable<ChatGptNode['message']>): ImportedMessage | null {
  const raw = (message.content as { text?: unknown } | undefined)?.text;
  if (typeof raw !== 'string') return null;
  let doc: { name?: unknown; content?: unknown };
  try {
    doc = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof doc.content !== 'string' || !doc.content.trim()) return null;
  const name = typeof doc.name === 'string' && doc.name.trim() ? doc.name.trim() : 'Canvas';
  return { role: 'assistant', text: clampMessageText(`Canvas: ${name}\n\n${doc.content}`), createdAt: isoTime(message.create_time) };
}

/** Text parts as written; images and other files become a short placeholder. */
function partsText(parts: unknown): string {
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part) => {
      if (typeof part === 'string') return part;
      if (!part || typeof part !== 'object') return '';
      const value = part as { content_type?: unknown; text?: unknown };
      if (typeof value.text === 'string') return value.text;
      if (typeof value.content_type === 'string' && value.content_type.includes('image')) return '[Image not included in import]';
      return '';
    })
    .filter(Boolean)
    .join('\n');
}
