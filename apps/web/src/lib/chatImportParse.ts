export interface ImportMessage { role: 'user' | 'assistant'; content: string }
export interface ParsedImportChat { title: string; messages: ImportMessage[] }

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/** The text of one ChatGPT mapping node, or null when it is not a non-empty user/assistant message. */
function nodeMessage(node: Obj | undefined): ImportMessage | null {
  const msg = isObj(node?.message) ? node.message : undefined;
  const author = isObj(msg?.author) ? msg.author.role : undefined;
  const parts = isObj(msg?.content) ? msg.content.parts : undefined;
  if ((author !== 'user' && author !== 'assistant') || !Array.isArray(parts)) return null;
  const text = parts.filter((p): p is string => typeof p === 'string').join('\n').trim();
  return text ? { role: author, content: text } : null;
}

/** The node the conversation ended on: `current_node`, else the newest node without children. */
function leafId(mapping: Record<string, Obj>, current: unknown): string | null {
  if (typeof current === 'string' && isObj(mapping[current])) return current;
  let best: string | null = null;
  let bestTime = -Infinity;
  for (const [id, node] of Object.entries(mapping)) {
    if (!isObj(node)) continue;
    if (Array.isArray(node.children) && node.children.length > 0) continue;
    const msg = isObj(node.message) ? node.message : undefined;
    const time = typeof msg?.create_time === 'number' ? msg.create_time : -1;
    if (best === null || time > bestTime) { best = id; bestTime = time; }
  }
  return best;
}

/** ChatGPT export: walks the active branch (leaf up to root, then reversed) so edited-away branches are left out. */
export function parseChatGptMapping(obj: Obj): ImportMessage[] {
  const mapping = obj.mapping as Record<string, Obj>;
  const chain: Obj[] = [];
  const seen = new Set<string>();
  let id = leafId(mapping, obj.current_node);
  while (id !== null && !seen.has(id) && isObj(mapping[id])) {
    seen.add(id);
    chain.push(mapping[id]);
    id = typeof mapping[id].parent === 'string' ? (mapping[id].parent as string) : null;
  }
  return chain.reverse().flatMap((node) => { const m = nodeMessage(node); return m ? [m] : []; });
}

/** Claude export: `chat_messages` in order. */
export function parseClaudeMessages(list: readonly unknown[]): ImportMessage[] {
  const out: ImportMessage[] = [];
  for (const m of list) {
    if (!isObj(m)) continue;
    const role = m.sender === 'human' ? 'user' : m.sender === 'assistant' ? 'assistant' : null;
    const text = typeof m.text === 'string' ? m.text.trim() : '';
    if (role && text) out.push({ role, content: text });
  }
  return out;
}

/** Reads a ChatGPT or Claude `conversations.json` value into chats that have at least one message. */
export function extractConversations(raw: unknown): ParsedImportChat[] {
  if (!Array.isArray(raw)) return [];
  const results: ParsedImportChat[] = [];
  for (const item of raw) {
    if (!isObj(item)) continue;
    const title = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : typeof item.name === 'string' && item.name.trim() ? item.name.trim() : 'Imported chat';
    const messages = isObj(item.mapping)
      ? parseChatGptMapping(item)
      : Array.isArray(item.chat_messages) ? parseClaudeMessages(item.chat_messages) : [];
    if (messages.length > 0) results.push({ title, messages });
  }
  return results;
}
