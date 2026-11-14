import type { SerializedMessage } from '../../types/session.js';
import { serializedMessageId } from '../session/messageSerializer.js';
import { maskSecrets } from '../server/serverSecrets.js';
import { cloudMessageId, uuidV5 } from './syncIds.js';

/** Marks a message that came down from the cloud, so it is never uploaded again. */
export const SYNCED_FLAG = 'flexcrew_synced';
export const MAX_BATCH = 100;

export interface UploadMessage {
  clientId: string;
  parentClientId: string | null;
  role: 'user' | 'assistant';
  kind: 'text';
  content: string;
  createdAt?: string;
}
export interface UploadBatch { afterClientId: string | null; messages: UploadMessage[] }
export type UploadPlan =
  | { status: 'ok'; batches: UploadBatch[]; tailClientId: string | null }
  | { status: 'resync'; reason: 'tail-missing' };

const ROLES: Record<string, 'user' | 'assistant' | undefined> = { human: 'user', ai: 'assistant' };

/** Only the words travel: image/file parts are dropped (the bytes stay on the device). */
function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((p) => (p && typeof p === 'object' && (p as { type?: string }).type === 'text' ? String((p as { text?: unknown }).text ?? '') : '')).join('');
}

/** The local message's stable identity: its stored id, or a position-based one for chats older than message ids. */
export function localMessageId(chatKey: string, m: SerializedMessage, index: number): string {
  return serializedMessageId(m) ?? uuidV5(`${chatKey}/#${index}`);
}

/**
 * What to upload, in order. Never uploaded, also for chats the user opted in: tool calls and results (they point at
 * the user's own disk and a web agent cannot replay them), system notes, empty turns, attachments, and anything that
 * came from the cloud in the first place. Secret-looking text is masked.
 */
export function planUpload(chatKey: string, history: readonly SerializedMessage[], tailClientId: string | null, createdAt?: (index: number) => string | undefined, scanFrom?: string | null): UploadPlan {
  const items = history.map((m, index) => ({ m, index, id: cloudMessageId(chatKey, localMessageId(chatKey, m, index)) }));
  let start = 0;
  // After another computer got in first, the server's tail is later than where this computer stopped (`scanFrom`).
  const gap = scanFrom !== undefined && scanFrom !== tailClientId;
  if (tailClientId) {
    const at = items.findIndex((i) => i.id === tailClientId);
    // The server's tail is the last message it has from us. If it is not in our history any more (rewind, edit),
    // the local copy and the cloud one have diverged and a human decides, not this function. After a gap it can be
    // missing only because the other computer's message was not downloaded yet: then what this computer wrote since
    // `scanFrom` is sent after that message.
    if (at >= 0) start = at + 1;
    else if (!gap) return { status: 'resync', reason: 'tail-missing' };
  }
  if (gap) {
    const from = scanFrom === null ? -1 : items.findIndex((i) => i.id === scanFrom);
    if (scanFrom !== null && from < 0) return { status: 'resync', reason: 'tail-missing' };
    // What this computer wrote in between is not in the cloud yet: scan from where it stopped.
    start = tailClientId && items.some((i) => i.id === tailClientId) ? Math.min(start, from + 1) : from + 1;
  }
  const out: UploadMessage[] = [];
  let parent: string | null = tailClientId;
  for (const { m, index, id } of items.slice(start)) {
    const role = ROLES[m.type];
    const text = maskSecrets(textOf(m.content)).trim();
    if (!role || !text || m.additional_kwargs?.[SYNCED_FLAG]) { if (m.additional_kwargs?.[SYNCED_FLAG]) parent = id; continue; }
    out.push({ clientId: id, parentClientId: parent, role, kind: 'text', content: text, createdAt: createdAt?.(index) });
    parent = id;
  }
  const batches: UploadBatch[] = [];
  let after = tailClientId;
  for (let i = 0; i < out.length; i += MAX_BATCH) {
    const messages = out.slice(i, i + MAX_BATCH);
    batches.push({ afterClientId: after, messages });
    after = messages[messages.length - 1]!.clientId;
  }
  return { status: 'ok', batches, tailClientId: after };
}
