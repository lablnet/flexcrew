import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';

/** Chrome Native Messaging host identifier registered in Chromium browsers. */
export const CHROME_NATIVE_HOST_NAME = 'com.flexcrew.browser_bridge';

/** Chrome Native Messaging enforces a 1 MiB message size limit from host to extension. */
export const MAX_NATIVE_MESSAGE_BYTES = 1024 * 1024;

/** Maximum local bridge RPC message size (slightly larger for base64 screenshots). */
export const MAX_BRIDGE_RPC_BYTES = 8 * 1024 * 1024;

export const ChromeBridgeActionSchema = z.enum([
  'ping',
  'list_tabs',
  'create_tab',
  'select_tab',
  'close_tab',
  'navigate',
  'snapshot',
  'screenshot',
  'click',
  'fill',
  'scroll',
  'back',
  'read_console',
  'read_network',
  'group_tabs',
  'agent_tab',
  'close_agent_tabs',
  'set_control',
]);
export type ChromeBridgeAction = z.infer<typeof ChromeBridgeActionSchema>;

/**
 * Actions that operate on page content. The extension only runs them on a tab
 * inside the FlexCrew tab group, and only when the tab still shows `expectedUrl`
 * (the URL the desktop app checked against Site Permissions).
 */
export const CHROME_BRIDGE_AGENT_PAGE_ACTIONS: readonly ChromeBridgeAction[] = [
  'snapshot',
  'screenshot',
  'click',
  'fill',
  'scroll',
  'back',
  'read_console',
  'read_network',
];

export const ChromeBridgeRequestSchema = z.object({
  id: z.string().min(1).max(100),
  action: ChromeBridgeActionSchema,
  tabId: z.number().int().positive().optional(),
  url: z.string().max(4000).optional(),
  /** URL the desktop app approved; the extension refuses the action if the tab has moved on. */
  expectedUrl: z.string().max(4000).optional(),
  selector: z.string().max(1000).optional(),
  ref: z.string().max(100).optional(),
  value: z.string().max(10000).optional(),
  pixels: z.number().int().min(-10000).max(10000).optional(),
  limit: z.number().int().min(1).max(200).optional(),
  /** For `set_control`: who has control of the agent's tab. */
  owner: z.enum(['none', 'agent', 'user']).optional(),
});
export type ChromeBridgeRequest = z.infer<typeof ChromeBridgeRequestSchema>;

export const ChromeBridgeResponseSchema = z.object({
  id: z.string().min(1).max(100),
  ok: z.boolean(),
  data: z.unknown().optional(),
  error: z.string().optional(),
});
export type ChromeBridgeResponse = z.infer<typeof ChromeBridgeResponseSchema>;

export const ChromeBridgeHelloSchema = z.object({
  type: z.literal('hello'),
  token: z.string().min(16).max(256),
  extensionVersion: z.string().max(40).optional(),
  browserName: z.string().max(80).optional(),
});
export type ChromeBridgeHello = z.infer<typeof ChromeBridgeHelloSchema>;

/**
 * Encode a JSON-serializable payload into Chrome Native Messaging wire format:
 * 4-byte unsigned little-endian length prefix followed by UTF-8 JSON bytes.
 */
export function encodeNativeMessage(payload: unknown, maxBytes = MAX_BRIDGE_RPC_BYTES): Buffer {
  const serialized = JSON.stringify(payload);
  // JSON.stringify returns undefined (not a string) for undefined, functions and symbols.
  if (typeof serialized !== 'string') {
    throw new Error('Native message payload must be JSON-serializable.');
  }
  const json = Buffer.from(serialized, 'utf8');
  if (json.byteLength > maxBytes) {
    throw new Error(`Native message exceeds maximum size (${json.byteLength} > ${maxBytes} bytes).`);
  }
  const header = Buffer.allocUnsafe(4);
  header.writeUInt32LE(json.byteLength, 0);
  return Buffer.concat([header, json]);
}

/**
 * Incremental decoder for 4-byte little-endian length-prefixed JSON frames
 * (used by both Chrome Native Messaging stdio and local Unix socket / named pipe RPC).
 *
 * Incoming chunks are queued with a running byte count and only concatenated once a
 * complete frame is available, so a large frame arriving in many small chunks costs
 * O(n) rather than O(n^2). Leftover bytes are copied out so a small remainder never
 * pins a large backing buffer.
 */
export class NativeMessageDecoder {
  private chunks: Buffer[] = [];
  private pendingBytes = 0;
  private readonly maxBytes: number;

  constructor(maxBytes = MAX_BRIDGE_RPC_BYTES) {
    this.maxBytes = maxBytes;
  }

  /** Feed raw bytes; returns every complete message decoded so far. Throws on an invalid frame length. */
  push(chunk: Buffer): unknown[] {
    if (chunk.length > 0) {
      this.chunks.push(chunk);
      this.pendingBytes += chunk.length;
    }
    if (this.pendingBytes < 4) return [];
    const firstLength = this.validateLength(this.peekLength());
    if (this.pendingBytes < 4 + firstLength) return [];

    // At least one full frame is queued: assemble once, then decode every complete frame.
    const buffered = this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks, this.pendingBytes);
    const messages: unknown[] = [];
    let offset = 0;
    try {
      while (buffered.length - offset >= 4) {
        const length = this.validateLength(buffered.readUInt32LE(offset));
        const end = offset + 4 + length;
        if (end > buffered.length) break;
        const body = buffered.toString('utf8', offset + 4, end);
        // Consume the frame before parsing so a malformed body is dropped, not retried forever.
        offset = end;
        messages.push(JSON.parse(body));
      }
    } finally {
      // Keep only unconsumed bytes, copied so they do not pin `buffered` (reset() may already have cleared state).
      if (this.pendingBytes > 0) {
        const remainder = buffered.length - offset;
        this.chunks = remainder > 0 ? [Buffer.from(buffered.subarray(offset))] : [];
        this.pendingBytes = remainder;
      }
    }
    return messages;
  }

  /** Throw (and drop buffered bytes) for a zero or oversized frame length. */
  private validateLength(length: number): number {
    if (length === 0 || length > this.maxBytes) {
      this.reset();
      throw new Error(`Invalid framed message length: ${length} bytes.`);
    }
    return length;
  }

  reset(): void {
    this.chunks = [];
    this.pendingBytes = 0;
  }

  /** Read the 4-byte length prefix, which may straddle several queued chunks. */
  private peekLength(): number {
    const first = this.chunks[0];
    if (first.length >= 4) return first.readUInt32LE(0);
    const header = Buffer.alloc(4);
    let offset = 0;
    for (const chunk of this.chunks) {
      offset += chunk.copy(header, offset, 0, Math.min(chunk.length, 4 - offset));
      if (offset === 4) break;
    }
    return header.readUInt32LE(0);
  }
}

/**
 * Longest Unix socket path we use. `sockaddr_un.sun_path` is 104 bytes on macOS and
 * 108 on Linux (including the NUL), so stay safely below both.
 */
const MAX_UNIX_SOCKET_PATH_BYTES = 100;

/**
 * Per-user, per-FlexCrew-home key that keeps bridge endpoints of different users
 * and different `FLEXCREW_HOME`s apart: first 16 hex chars of
 * sha256(`${username}\0${path.resolve(flexcrewHome)}`).
 *
 * native/chrome-extension/native-host.mjs derives the same key and endpoint
 * independently (it cannot import core); any change here must be mirrored there.
 */
export function getChromeBridgeEndpointKey(flexcrewHome = getFlexCrewHome()): string {
  return createHash('sha256')
    .update(`${os.userInfo().username}\0${path.resolve(flexcrewHome)}`)
    .digest('hex')
    .slice(0, 16);
}

/**
 * Local IPC endpoint for the Chrome Extension Native Messaging bridge.
 * - Windows: named pipe `\\.\pipe\flexcrew-chrome-bridge-<key>` (pipes are a global
 *   namespace, so the key prevents another user or home from claiming ours).
 * - Elsewhere: `<home>/browser/chrome-bridge.sock`, or `~/.flexcrew-bridge-<key>.sock`
 *   when that path would exceed the Unix socket path limit.
 * Mirrored in native/chrome-extension/native-host.mjs; keep both in sync.
 */
export function getChromeBridgeSocketPath(flexcrewHome = getFlexCrewHome()): string {
  return resolveChromeBridgeSocketPath(flexcrewHome, process.platform);
}

/** Platform-explicit form of {@link getChromeBridgeSocketPath}, exported for tests. */
export function resolveChromeBridgeSocketPath(flexcrewHome: string, platform: NodeJS.Platform): string {
  const key = getChromeBridgeEndpointKey(flexcrewHome);
  if (platform === 'win32') {
    return `\\\\.\\pipe\\flexcrew-chrome-bridge-${key}`;
  }
  const preferred = path.join(flexcrewHome, 'browser', 'chrome-bridge.sock');
  if (Buffer.byteLength(preferred) <= MAX_UNIX_SOCKET_PATH_BYTES) return preferred;
  return path.join(os.homedir(), `.flexcrew-bridge-${key}.sock`);
}

/** Per-installation auth token path protecting the local Chrome bridge socket. */
export function getChromeBridgeTokenPath(flexcrewHome = getFlexCrewHome()): string {
  return path.join(flexcrewHome, 'browser', 'chrome-bridge.token');
}
