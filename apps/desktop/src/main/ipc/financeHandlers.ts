import { dialog, type IpcMainInvokeEvent } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { getFinanceStore } from '@flexcrew/core/services/finance/store.js';
import { parseFinanceFile } from '@flexcrew/core/services/finance/importFile.js';
import { clearFinanceWorkspace } from '@flexcrew/core/services/finance/context.js';
import type { FinanceWorkspaceInput } from '@flexcrew/core/types/finance.js';
import { parentFromEvent } from '../dialogUtils.js';

type Handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

/** Finance IPC is transport only; storage, validation and calculations belong to core. */
export function registerFinanceHandlers(handle: Handle, isBusy: () => boolean): void {
  handle('finance:list', () => getFinanceStore().list());
  handle('finance:load', (_event, id: string) => getFinanceStore().load(id));
  handle('finance:save', (_event, input: FinanceWorkspaceInput) => {
    if (isBusy()) throw new Error('Wait for the agent to finish before saving workspace changes.');
    return getFinanceStore().save(input);
  });
  handle('finance:delete', (_event, id: string, revision: number) => {
    // Renderer input is untrusted: reject malformed values before any disk lock is taken.
    if (typeof id !== 'string' || !Number.isSafeInteger(revision) || revision < 1) throw new Error('Invalid workspace delete request.');
    if (isBusy()) throw new Error('Wait for the agent to finish before deleting a workspace.');
    getFinanceStore().delete(id, revision);
    // Defensive: bindings normally exist only during a turn, which isBusy() already excludes.
    clearFinanceWorkspace(`finance-${id}`);
  });
  handle('finance:pick-import', async (event) => {
    const parent = parentFromEvent(event);
    const options = { title: 'Import Finance data', properties: ['openFile'] as Array<'openFile'>, filters: [{ name: 'Finance data', extensions: ['csv', 'xlsx'] }] };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    const file = result.filePaths[0];
    if (result.canceled || !file) return null;
    if ((await stat(file)).size > 5_000_000) throw new Error('Choose a file smaller than 5 MB.');
    return parseFinanceFile(basename(file), await readFile(file));
  });
}
