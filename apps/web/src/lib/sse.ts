import type { RunEvent } from './types.js';

/**
 * Parses a Server-Sent Events byte stream into run events. Comment lines (heartbeats) and malformed
 * blocks are skipped. Works on `fetch` response bodies, which (unlike `EventSource`) allow auth headers.
 */
export async function* parseRunEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<RunEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary: number;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const event = parseBlock(block);
        if (event) yield event;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function parseBlock(block: string): RunEvent | null {
  let id = 0;
  let type = '';
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith(':')) continue;
    if (line.startsWith('id:')) id = Number(line.slice(3).trim());
    else if (line.startsWith('event:')) type = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (!type || !data.length) return null;
  try {
    return { id, type, data: JSON.parse(data.join('\n')) } as RunEvent;
  } catch {
    return null;
  }
}
