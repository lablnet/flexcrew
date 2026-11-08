import { createHash } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Fixed namespace so the same chat message always maps to the same cloud id on every device.
const NAMESPACE = Buffer.from('5f3c0b9e8a4d4c2b9d6e1a7f2b3c4d5e', 'hex');

/** A name-based (v5) uuid: deterministic, so a retried upload names the same message. */
export function uuidV5(name: string): string {
  const hash = createHash('sha1').update(NAMESPACE).update(name).digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const isUuid = (value: string): boolean => UUID.test(value);

/** The cloud id of a local message: its own id when that already is a uuid, otherwise derived from chat and id. */
export function cloudMessageId(chatKey: string, localId: string): string {
  return isUuid(localId) ? localId.toLowerCase() : uuidV5(`${chatKey}/${localId}`);
}
