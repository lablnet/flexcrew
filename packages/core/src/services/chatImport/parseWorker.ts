import { readFile, stat } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import type { ParsedChatExport } from '../../types/chatImport.js';
import { DEFAULT_ARCHIVE_LIMITS, readExportFiles } from './archive.js';
import { parseChatExport } from './parse.js';

/** Messages a chat import parse worker sends back; nothing else crosses the thread boundary. */
export type ParseWorkerMessage = { type: 'result'; parsed: ParsedChatExport } | { type: 'error'; message: string };

/**
 * Read and parse an export file: the whole job a worker does. The raw file, its decompressed
 * text and the parsed JSON stay in the worker; only the reduced conversations are returned.
 */
export async function parseExportFile(filePath: string, fileName: string): Promise<ParsedChatExport> {
  // Checked again here, right before reading, so a file swapped after the picker cannot slip past.
  if ((await stat(filePath)).size > DEFAULT_ARCHIVE_LIMITS.maxFileBytes) {
    throw new Error('This file is too large to import. Extract conversations.json from the zip and import that file instead.');
  }
  return parseChatExport(await readExportFiles(fileName, await readFile(filePath)));
}

/** Entry point of the worker thread started by `parseExportInWorker`. */
export function runChatImportParseWorker(): void {
  const port = parentPort;
  if (!port) throw new Error('The chat import worker needs a parent port.');
  const { filePath, fileName } = workerData as { filePath: string; fileName: string };
  parseExportFile(filePath, fileName)
    .then((parsed) => port.postMessage({ type: 'result', parsed } satisfies ParseWorkerMessage))
    .catch((error: unknown) => port.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) } satisfies ParseWorkerMessage))
    .finally(() => port.close());
}
