import type { SerializedMessage } from '../../types/session.js';
import { serializedMessageId } from '../session/messageSerializer.js';
import { SYNCED_FLAG, localMessageId } from './planUpload.js';
import { cloudMessageId } from './syncIds.js';

export interface RemoteMessage {
  seq: number;
  id: string;
  clientId: string | null;
  role: string;
  content: string;
  createdAt: string;
}

export interface DownloadResult {
  /** Messages to append to the local history, oldest first. */
  append: SerializedMessage[];
  /** The highest `seq` seen, to ask for the next page after it. */
  cursor: number;
}

/**
 * The cloud messages this device does not have yet. Only user/assistant words are taken (the server's tool and
 * activity rows are web-side steps), they keep the cloud id so they are never matched twice, and they are flagged
 * so `planUpload` never sends them back. The text is data: it becomes an ordinary message, nothing more.
 */
export function applyDownload(chatKey: string, history: readonly SerializedMessage[], remote: readonly RemoteMessage[], cursor: number): DownloadResult {
  const have = new Set(history.map((m, i) => cloudMessageId(chatKey, localMessageId(chatKey, m, i))));
  for (const m of history) { const id = serializedMessageId(m); if (id) have.add(id.toLowerCase()); }
  const append: SerializedMessage[] = [];
  let next = cursor;
  for (const r of [...remote].sort((a, b) => a.seq - b.seq)) {
    next = Math.max(next, r.seq);
    const id = (r.clientId ?? r.id).toLowerCase();
    const type = r.role === 'user' ? 'human' : r.role === 'assistant' ? 'ai' : null;
    if (!type || have.has(id) || !r.content.trim()) continue;
    have.add(id);
    append.push({ type, content: r.content, additional_kwargs: { flexcrew_message_id: id, [SYNCED_FLAG]: true, timestamp: r.createdAt } });
  }
  return { append, cursor: next };
}
