import { dialog, type IpcMainInvokeEvent } from 'electron';
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { DEFAULT_ARCHIVE_LIMITS } from '@flexcrew/core/services/chatImport/archive.js';
import { assertCanImport, buildChatImportPreview, importChatExport } from '@flexcrew/core/services/chatImport/importer.js';
import { parseExportInWorker } from '@flexcrew/core/services/chatImport/parseClient.js';
import type { SessionStorageProvider } from '@flexcrew/core/services/storage/types.js';
import type { ChatImportPreview, ChatImportResult } from '@flexcrew/core/types/chatImport.js';
import { PendingChatImports } from '../chatImport/pendingImports.js';
import { parentFromEvent } from '../dialogUtils.js';

type Handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

/**
 * Chat import IPC is transport only. The export is chosen with the host file picker, read and
 * parsed by core in a worker thread (so the app stays responsive), and held here until the user
 * confirms; parsing rules and storage live in core `services/chatImport/`.
 */
export function registerChatImportHandlers(handle: Handle, sessions: () => SessionStorageProvider): void {
  const pending = new PendingChatImports();
  // Built next to the main bundle (electron.vite.config.ts `chatImportWorker` entry).
  const workerFile = new URL('./chatImportWorker.js', import.meta.url);

  handle('chat-import:pick', async (event): Promise<ChatImportPreview | null> => {
    // Fail before the user picks a file when this storage cannot import at all.
    assertCanImport(sessions());
    const parent = parentFromEvent(event);
    const options = {
      title: 'Import chats from ChatGPT or Claude',
      properties: ['openFile'] as Array<'openFile'>,
      filters: [{ name: 'ChatGPT or Claude export', extensions: ['zip', 'json'] }],
    };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    const file = result.filePaths[0];
    if (result.canceled || !file) return null;
    // Refuse a huge file before reading it into memory.
    if ((await stat(file)).size > DEFAULT_ARCHIVE_LIMITS.maxFileBytes) {
      throw new Error('This file is too large to import. Extract conversations.json from the zip and import that file instead.');
    }
    const fileName = basename(file);
    const parsed = await parseExportInWorker(workerFile, file, fileName);
    // Hold the export only once its preview exists, so a failure never leaves it in memory.
    const preview = await buildChatImportPreview(parsed, fileName, '', sessions());
    return { ...preview, token: pending.hold(parsed, fileName) };
  });

  handle('chat-import:confirm', (_event, token: unknown): Promise<ChatImportResult> => importChatExport(pending.take(token).parsed, sessions()));

  handle('chat-import:cancel', (_event, token: unknown) => pending.discard(token));
}
