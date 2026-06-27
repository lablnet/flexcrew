import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  offlineModelFileUrl,
  verifyOfflineModelFile,
  type OfflineModelFile,
  type OfflineVoiceModelSpec,
} from '@flexcrew/core/services/voice/offlineModels.js';

/**
 * Host-side downloader for pinned offline voice models.
 *
 * Every manifest file is fetched from its immutable `/resolve/<revision>/` URL into a private
 * staging directory while being hashed; a file larger than its pinned size is aborted immediately.
 * Only after every file matches its SHA-256 and size is the staging directory moved into place and
 * the install marker written (by the caller). Any failure or cancellation deletes the staging copy,
 * so an unverified file is never loaded.
 */

export interface DownloadProgress {
  file: string;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
}

export type FetchLike = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

export interface DownloadModelOptions {
  /** Cache root; staging happens under `<cacheRoot>/.staging/`. */
  cacheRoot: string;
  /** Final directory (`<cacheRoot>/<repoId>`); replaced only after verification succeeds. */
  installDir: string;
  signal: AbortSignal;
  fetchImpl: FetchLike;
  onProgress?: (progress: DownloadProgress) => void;
}

function targetPath(root: string, file: OfflineModelFile): string {
  const resolved = path.resolve(root, ...file.path.split('/'));
  // Manifest paths are trusted constants, but never let one escape the staging directory.
  if (!resolved.startsWith(path.resolve(root) + path.sep)) throw new Error(`Invalid model file path: ${file.path}`);
  return resolved;
}

async function downloadFile(
  spec: OfflineVoiceModelSpec,
  file: OfflineModelFile,
  destination: string,
  options: DownloadModelOptions,
  onBytes: (count: number) => void
): Promise<void> {
  const response = await options.fetchImpl(offlineModelFileUrl(spec, file), { signal: options.signal });
  if (!response.ok || !response.body) {
    throw new Error(`Downloading ${file.path} failed (HTTP ${response.status}).`);
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const hash = createHash('sha256');
  let received = 0;
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      if (received > file.bytes) {
        callback(new Error(`${file.path}: server sent more than the pinned ${file.bytes} bytes.`));
        return;
      }
      hash.update(chunk);
      onBytes(chunk.length);
      callback(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body as import('node:stream/web').ReadableStream<Uint8Array>),
    meter,
    fs.createWriteStream(destination, { mode: 0o600 }),
    { signal: options.signal }
  );
  const verdict = verifyOfflineModelFile(file, hash.digest('hex'), received);
  if (!verdict.ok) throw new Error(`Verification failed: ${verdict.message}`);
}

/** Download, verify and install every file of `spec`. Throws (after cleaning up) on any failure. */
export async function downloadAndVerifyModel(spec: OfflineVoiceModelSpec, options: DownloadModelOptions): Promise<void> {
  const staging = path.join(options.cacheRoot, '.staging', `${spec.id}-${randomUUID()}`);
  fs.mkdirSync(staging, { recursive: true });
  const totalBytes = spec.files.reduce((sum, file) => sum + file.bytes, 0);
  let loadedBytes = 0;
  try {
    for (const file of spec.files) {
      if (options.signal.aborted) throw new Error('Download cancelled.');
      await downloadFile(spec, file, targetPath(staging, file), options, (count) => {
        loadedBytes += count;
        options.onProgress?.({
          file: file.path,
          loadedBytes,
          totalBytes,
          percent: Math.min(99, Math.round((loadedBytes / totalBytes) * 100)),
        });
      });
    }
    // Everything verified: swap the staging copy in place of any previous (possibly unverified) install.
    fs.rmSync(options.installDir, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(options.installDir), { recursive: true });
    fs.renameSync(staging, options.installDir);
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}
