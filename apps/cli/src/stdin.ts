const MAX_STDIN_BYTES = 5 * 1024 * 1024;

async function readRawStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of process.stdin) {
    const buf = Buffer.from(chunk);
    total += buf.byteLength;
    if (total > MAX_STDIN_BYTES) {
      throw new Error(`Stdin input exceeds the ${MAX_STDIN_BYTES / (1024 * 1024)} MB limit.`);
    }
    chunks.push(buf);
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
 * Read stdin as a query string. Files are never implicitly attached from raw stdin;
 * pass `--attach <path>` to attach local files explicitly.
 */
export async function readStdinPayload(_cwd: string): Promise<StdinPayload> {
  const raw = await readRawStdin();
  if (!raw) return { query: '', attachPaths: [] };
  return { query: raw, attachPaths: [] };
}