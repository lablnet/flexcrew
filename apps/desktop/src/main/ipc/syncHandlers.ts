import { getStorageProvider } from '@flexcrew/core';
import type { IpcHandle } from './ipcTypes.js';
import { getDesktopAppRoot } from '../desktopPaths.js';
import { getChatSync } from '../sync/syncRuntime.js';
import type { ChatSyncInfo } from '../../shared/types/chatSync.js';

const NO_SYNC: ChatSyncInfo = { place: 'unavailable', status: null, canChoose: false };

function chatName(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 255) throw new Error('A chat name is needed.');
  return value;
}

/** Per-chat "Sync with cloud". Every change is the user's own click; the renderer never sees tokens or message text. */
export function registerSyncIpcHandlers(handle: IpcHandle): void {
  handle('sync:info', (_e, name: unknown): ChatSyncInfo => getChatSync()?.info(chatName(name)) ?? NO_SYNC);
  // How many messages turning sync on would upload, so the confirmation can say so.
  handle('sync:preview', async (_e, name: unknown) => {
    const messages = await getStorageProvider(getDesktopAppRoot()).sessions.load(chatName(name));
    return { messageCount: messages?.length ?? 0 };
  });
  handle('sync:set-choice', async (_e, name: unknown, choice: unknown, options: unknown): Promise<ChatSyncInfo> => {
    if (choice !== 'cloud' && choice !== 'device') throw new Error('Choose cloud or device.');
    const deleteCloudCopy = !!(options && typeof options === 'object' && (options as { deleteCloudCopy?: unknown }).deleteCloudCopy === true);
    return (await getChatSync()?.setChoice(chatName(name), choice, { deleteCloudCopy })) ?? NO_SYNC;
  });
  // "Take over": the user decided to continue here although another device holds the chat.
  handle('sync:take-over', async (_e, name: unknown) => { await getChatSync()?.syncChat(chatName(name), { takeOver: true }); return getChatSync()?.info(chatName(name)) ?? NO_SYNC; });
  handle('sync:retry', async (_e, name: unknown) => { await getChatSync()?.syncChat(chatName(name)); return getChatSync()?.info(chatName(name)) ?? NO_SYNC; });
  handle('sync:resync', async (_e, name: unknown, mode: unknown): Promise<ChatSyncInfo> => {
    if (mode !== 'new-copy' && mode !== 'replace') throw new Error('Choose how to resync.');
    return (await getChatSync()?.resync(chatName(name), mode)) ?? NO_SYNC;
  });
}
