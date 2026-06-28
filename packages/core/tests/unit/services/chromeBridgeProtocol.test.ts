import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getChromeBridgeEndpointKey,
  resolveChromeBridgeSocketPath,
  ChromeBridgeRequestSchema,
  ChromeBridgeResponseSchema,
  NativeMessageDecoder,
  encodeNativeMessage,
} from '../../../src/services/browser/chromeBridgeProtocol.js';

describe('chromeBridgeProtocol', () => {
  it('encodes and decodes length-prefixed native messages across fragmented chunks', () => {
    const msg1 = { id: 'req-1', action: 'list_tabs' };
    const msg2 = { id: 'req-2', action: 'navigate', url: 'https://example.com' };
    const combined = Buffer.concat([encodeNativeMessage(msg1), encodeNativeMessage(msg2)]);

    const decoder = new NativeMessageDecoder();
    const out: unknown[] = [];
    // Feed 3 bytes at a time to simulate arbitrary TCP/stdio chunking.
    for (let i = 0; i < combined.length; i += 3) {
      out.push(...decoder.push(combined.subarray(i, i + 3)));
    }

    expect(out).toEqual([msg1, msg2]);
  });

  it('rejects frames exceeding maxBytes', () => {
    expect(() => encodeNativeMessage({ payload: 'x'.repeat(200) }, 50)).toThrow();
    const badHeader = Buffer.alloc(8);
    badHeader.writeUInt32LE(99999999, 0);
    const decoder = new NativeMessageDecoder(1024);
    expect(() => decoder.push(badHeader)).toThrow(/Invalid framed message length/);
  });

  it('validates bridge request and response schemas', () => {
    expect(
      ChromeBridgeRequestSchema.parse({ id: '1', action: 'navigate', url: 'https://flexcrew.dev' })
    ).toMatchObject({ action: 'navigate' });
    expect(ChromeBridgeResponseSchema.parse({ id: '1', ok: true, data: { tabs: [] } })).toMatchObject({
      ok: true,
    });
  });

  it('decodes split headers, many frames per chunk, and frames following a remainder', () => {
    const msgs = Array.from({ length: 50 }, (_, i) => ({ id: `r${i}`, action: 'ping' }));
    const wire = Buffer.concat(msgs.map((m) => encodeNativeMessage(m)));
    const decoder = new NativeMessageDecoder();
    // Split inside the first header, then deliver everything else at once.
    expect(decoder.push(wire.subarray(0, 2))).toEqual([]);
    expect(decoder.push(wire.subarray(2, 3))).toEqual([]);
    expect(decoder.push(wire.subarray(3))).toEqual(msgs);

    const big = { id: 'big', action: 'snapshot', value: 'y'.repeat(9000) };
    const bigWire = encodeNativeMessage(big);
    const out: unknown[] = [];
    for (let i = 0; i < bigWire.length; i += 1000) {
      out.push(...decoder.push(bigWire.subarray(i, i + 1000)));
    }
    expect(out).toEqual([big]);
  });

  it('copies a small remainder instead of retaining the caller buffer', () => {
    const msg = { id: 'a', action: 'ping' };
    const next = encodeNativeMessage({ id: 'b', action: 'ping' });
    const chunk = Buffer.concat([encodeNativeMessage(msg), next.subarray(0, 5)]);
    const decoder = new NativeMessageDecoder();
    expect(decoder.push(chunk)).toEqual([msg]);
    chunk.fill(0); // Mutating the caller's buffer must not corrupt the queued remainder.
    expect(decoder.push(next.subarray(5))).toEqual([{ id: 'b', action: 'ping' }]);
  });

  it('resets after an invalid length and after reset()', () => {
    const decoder = new NativeMessageDecoder(1024);
    const zero = Buffer.alloc(4);
    expect(() => decoder.push(zero)).toThrow(/Invalid framed message length: 0/);
    const msg = { id: 'ok', action: 'ping' };
    expect(decoder.push(encodeNativeMessage(msg))).toEqual([msg]);

    decoder.push(encodeNativeMessage(msg).subarray(0, 6));
    decoder.reset();
    expect(decoder.push(encodeNativeMessage(msg))).toEqual([msg]);
  });

  it('derives the bridge endpoint key from the user and resolved home', () => {
    const home = path.join(os.tmpdir(), 'fc-home');
    const expected = createHash('sha256')
      .update(`${os.userInfo().username}\0${path.resolve(home)}`)
      .digest('hex')
      .slice(0, 16);
    expect(getChromeBridgeEndpointKey(home)).toBe(expected);
    expect(getChromeBridgeEndpointKey(`${home}/./`)).toBe(expected);
    expect(getChromeBridgeEndpointKey(path.join(os.tmpdir(), 'other'))).not.toBe(expected);
  });

  it('uses a per-key named pipe on Windows and a short socket path elsewhere', () => {
    const home = path.join(os.tmpdir(), 'fc-home');
    const key = getChromeBridgeEndpointKey(home);
    expect(resolveChromeBridgeSocketPath(home, 'win32')).toBe(
      `\\\\.\\pipe\\flexcrew-chrome-bridge-${key}`
    );
    expect(resolveChromeBridgeSocketPath(home, 'darwin')).toBe(
      path.join(home, 'browser', 'chrome-bridge.sock')
    );

    const longHome = path.join(os.tmpdir(), 'x'.repeat(120));
    const longKey = getChromeBridgeEndpointKey(longHome);
    expect(resolveChromeBridgeSocketPath(longHome, 'linux')).toBe(
      path.join(os.homedir(), `.flexcrew-bridge-${longKey}.sock`)
    );
  });
});

describe('encodeNativeMessage non-JSON payloads', () => {
  it('throws a clear error instead of a Buffer type error', async () => {
    const { encodeNativeMessage } = await import('../../../src/services/browser/chromeBridgeProtocol.js');
    expect(() => encodeNativeMessage(undefined)).toThrow(/JSON-serializable/);
    expect(() => encodeNativeMessage(() => 1)).toThrow(/JSON-serializable/);
  });
});
