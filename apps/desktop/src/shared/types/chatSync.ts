/** A chat's sync information, as the windows see it (see docs/chat-sync.md). */
export type ChatSyncPlace = 'cloud' | 'device' | 'unavailable';
export type ChatSyncStatus = 'synced' | 'syncing' | 'offline' | 'signed-out' | 'held-elsewhere' | 'needs-resync' | 'error';

export interface ChatSyncInfo {
  place: ChatSyncPlace;
  /** `null` when the chat is not synced. */
  status: ChatSyncStatus | null;
  /** The "Sync with cloud" switch may be shown for this chat. */
  canChoose: boolean;
}

export interface ChatSyncChange { name: string; info: ChatSyncInfo }
