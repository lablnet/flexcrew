import { describe, expect, it } from 'vitest';
import { parseRunEvents } from './sse.js';

const streamOf = (...chunks: string[]) => new ReadableStream<Uint8Array>({
  start(controller) { for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk)); controller.close(); },
});

async function collect(stream: ReadableStream<Uint8Array>) {
  const events = [];
  for await (const event of parseRunEvents(stream)) events.push(event);
  return events;
}

describe('parseRunEvents', () => {
  it('parses events split across chunk boundaries', async () => {
    const events = await collect(streamOf('id: 1\nevent: delta\ndata: {"te', 'xt":"hi"}\n\nid: 2\nevent: done\ndata: {"status":"completed"}\n\n'));
    expect(events).toEqual([{ id: 1, type: 'delta', data: { text: 'hi' } }, { id: 2, type: 'done', data: { status: 'completed' } }]);
  });

  it('skips heartbeats and malformed blocks', async () => {
    const events = await collect(streamOf(': ping\n\n', 'id: 1\nevent: delta\ndata: not-json\n\n', 'event: delta\n\n', 'id: 2\nevent: delta\ndata: {"text":"ok"}\n\n'));
    expect(events).toEqual([{ id: 2, type: 'delta', data: { text: 'ok' } }]);
  });

  it('handles multi-byte characters split between chunks', async () => {
    const bytes = new TextEncoder().encode('id: 1\nevent: delta\ndata: {"text":"héllo ✓"}\n\n');
    const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes.slice(0, 33)); c.enqueue(bytes.slice(33)); c.close(); } });
    expect((await collect(stream))[0]).toMatchObject({ data: { text: 'héllo ✓' } });
  });
});
