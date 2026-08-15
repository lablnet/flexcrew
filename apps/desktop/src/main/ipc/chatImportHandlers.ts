import { dialog, type IpcMainInvokeEvent } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { DEFAULT_ARCHIVE_LIMITS, readExportFiles } from '@flexcrew/core/services/chatImport/archive.js';
import { buildChatImportPreview, importChatExport } from '@flexcrew/core/services/chatImport/importer.js';
import { parseChatExport } from '@flexcrew/core/services/chatImport/parse.js';
import type { SessionStorageProvider } from '@flexcrew/core/services/storage/types.js';
import type { ChatImportPreview, ChatImportResult } from '@flexcrew/core/types/chatImport.js';
import { PendingChatImports } from '../chatImport/pendingImports.js';
import { parentFromEvent } from '../dialogUtils.js';

type Handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

/**
 * Chat import IPC is transport only. The export is chosen with the host file picker, read and
 * parsed in the host by core, and held here until the user confirms; parsing rules and
 * storage live in core `services/chatImport/`.
 */
export function registerChatImportHandlers(handle: Handle, sessions: () => SessionStorageProvider): void {
  const pending = new PendingChatImports();

  handle('chat-import:pick', async (event): Promise<ChatImportPreview | null> => {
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
    const parsed = parseChatExport(await readExportFiles(fileName, await readFile(file)));
    return buildChatImportPreview(parsed, fileName, pending.hold(parsed, fileName), sessions());
  });

  handle('chat-import:confirm', (_event, token: unknown): Promise<ChatImportResult> => importChatExport(pending.take(token).parsed, sessions()));

  handle('chat-import:cancel', (_event, token: unknown) => pending.discard(token));
}
