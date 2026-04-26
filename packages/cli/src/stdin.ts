import * as fs from 'fs';
import * as path from 'path';

async function readRawStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf-8').trim();
}

export async function readStdinIfAvailable(): Promise<string> {
  return readRawStdin();
}

export interface StdinPayload {
  query: string;
  attachPaths: string[];
}

/**
 * Read stdin once — either as a query string or as one attachment path per line.
 */
export async function readStdinPayload(cwd: string): Promise<StdinPayload> {
  const raw = await readRawStdin();
  if (!raw) return { query: '', attachPaths: [] };

  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { query: '', attachPaths: [] };

  const resolved = lines.map((l) => path.resolve(cwd, l));
  const allExist = resolved.every((p) => fs.existsSync(p));
  if (allExist) {
    return { query: '', attachPaths: resolved };
  }

  return { query: raw, attachPaths: [] };
}