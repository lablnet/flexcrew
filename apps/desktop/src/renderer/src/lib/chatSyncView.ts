import type { ChatSyncInfo, ChatSyncStatus } from '../../../shared/types/chatSync.js';

const STATUS_LABEL: Record<ChatSyncStatus, string> = {
  synced: 'Synced with cloud',
  syncing: 'Syncing…',
  offline: 'Offline: will sync when connected',
  'signed-out': 'Signed out: sign in to keep syncing',
  'held-elsewhere': 'Open on another device',
  'needs-resync': 'This chat changed here and in the cloud',
  error: 'Sync failed',
};

/** The short text beside the cloud icon. */
export function syncLabel(info: ChatSyncInfo): string {
  if (info.place === 'device') return 'This device only';
  if (info.place === 'cloud') return info.status ? STATUS_LABEL[info.status] : 'Synced with cloud';
  return '';
}

/** Whether the chat is syncing without a problem, for the icon colour. */
export const syncHealthy = (info: ChatSyncInfo): boolean => info.place === 'cloud' && (info.status === 'synced' || info.status === 'syncing' || info.status === null);

/** What the confirmation says before a chat is uploaded. */
export function enableCopy(messageCount: number): string {
  if (messageCount <= 0) return 'New messages in this chat will be saved to your account and can be read on the web.';
  const what = messageCount === 1 ? '1 message' : `${messageCount.toLocaleString()} messages`;
  return `This uploads the text of ${what} to your account. Files, images and tool output stay on this computer.`;
}

/** Which follow-up action a status offers, if any. */
export function syncRecovery(info: ChatSyncInfo): { kind: 'retry' | 'take-over'; label: string } | null {
  if (info.place !== 'cloud') return null;
  if (info.status === 'held-elsewhere') return { kind: 'take-over', label: 'Continue here' };
  if (info.status === 'error' || info.status === 'offline') return { kind: 'retry', label: 'Try again' };
  return null;
}
