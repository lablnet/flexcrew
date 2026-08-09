import JSZip from 'jszip';

/**
 * Reads the conversation files out of an export the user picked: a .zip as downloaded, or a
 * conversations JSON file already extracted from it. Only JSON entries whose name starts with
 * "conversations" are read; images, chat.html and other files are never decompressed.
 *
 * The file is untrusted, so sizes are capped before and during decompression (a small zip can
 * expand to gigabytes).
 */

export interface ArchiveLimits {
  /** Largest file accepted (the zip or JSON on disk). */
  maxFileBytes: number;
  /** Largest single decompressed conversations file. */
  maxEntryBytes: number;
  /** Largest total decompressed size of all conversations files. */
  maxTotalBytes: number;
  maxEntries: number;
}

export const DEFAULT_ARCHIVE_LIMITS: ArchiveLimits = {
  maxFileBytes: 1024 * 1024 * 1024,
  maxEntryBytes: 400 * 1024 * 1024,
  maxTotalBytes: 800 * 1024 * 1024,
  maxEntries: 200,
};

export interface ExportFile {
  /** Path inside the zip, or the file name for a plain JSON file. */
  path: string;
  text: string;
}

/** Sharded ("conversations-000.json") and single ("conversations.json") layouts, in any folder. */
const CONVERSATIONS_FILE = /(^|\/)conversations(?:[-_]?\d+)?\.json$/i;

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

export function isZip(bytes: Uint8Array): boolean {
  return ZIP_MAGIC.every((byte, index) => bytes[index] === byte);
}

/** The conversation JSON files of an export, in a stable order. Throws a readable error otherwise. */
export async function readExportFiles(fileName: string, bytes: Uint8Array, limits: ArchiveLimits = DEFAULT_ARCHIVE_LIMITS): Promise<ExportFile[]> {
  if (bytes.byteLength > limits.maxFileBytes) {
    throw new Error(`This file is larger than ${Math.round(limits.maxFileBytes / 1024 / 1024)} MB. Extract conversations.json from the zip and import that file instead.`);
  }
  if (!isZip(bytes)) {
    if (bytes.byteLength > limits.maxEntryBytes) throw new Error('This conversations file is too large to import.');
    return [{ path: fileName, text: new TextDecoder('utf-8', { fatal: false }).decode(bytes) }];
  }
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error('This zip file could not be opened. Download the export again and choose the .zip you received.');
  }
  const entries = Object.values(zip.files)
    .filter((entry) => !entry.dir && CONVERSATIONS_FILE.test(entry.name) && !entry.name.split('/').includes('__MACOSX'))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  if (!entries.length) throw new Error('No conversations were found in this zip. Choose the export from ChatGPT or Claude.');
  if (entries.length > limits.maxEntries) throw new Error('This zip has too many conversation files to import.');
  const files: ExportFile[] = [];
  let total = 0;
  for (const entry of entries) {
    const text = await readCapped(entry, Math.min(limits.maxEntryBytes, limits.maxTotalBytes - total));
    total += text.length;
    files.push({ path: entry.name, text });
  }
  return files;
}

/** Decompress one entry, stopping (and discarding the stream) as soon as it grows past `cap` bytes. */
function readCapped(entry: JSZip.JSZipObject, cap: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const stream = entry.nodeStream('nodebuffer');
    stream.on('data', (chunk: Buffer) => {
      size += chunk.byteLength;
      if (size > cap) {
        stream.removeAllListeners('data');
        stream.removeAllListeners('end');
        if ('destroy' in stream && typeof stream.destroy === 'function') stream.destroy();
        reject(new Error('The conversations in this export are too large to import.'));
        return;
      }
      chunks.push(chunk);
    });
    stream.on('error', () => reject(new Error('Part of this zip is damaged. Download the export again.')));
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}
