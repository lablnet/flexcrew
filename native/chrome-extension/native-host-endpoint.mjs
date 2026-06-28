/**
 * Endpoint of FlexCrew Desktop's local Chrome bridge, for the native host.
 *
 * MUST stay identical to `resolveChromeBridgeSocketPath` in
 * packages/core/src/services/browser/chromeBridgeProtocol.ts. The native host runs
 * as plain Node from Chrome's launcher and cannot import TypeScript, so the rule is
 * duplicated here; apps/desktop/tests/chrome-native-host-endpoint.test.ts compares both.
 * - key = first 16 hex chars of sha256(`${username}\0${resolved FLEXCREW_HOME}`),
 *   so each user and each FlexCrew home gets its own endpoint.
 * - Windows: a named pipe scoped by that key.
 * - Elsewhere: `<home>/browser/chrome-bridge.sock`, falling back to a short path in
 *   the user's home directory when it would exceed the ~104-byte sun_path limit.
 */
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

/** Longest Unix socket path used; below macOS (104) and Linux (108) sun_path limits. */
const MAX_UNIX_SOCKET_PATH_BYTES = 100;

export function chromeBridgeSocketPath(flexcrewHome, platform = process.platform) {
  const key = createHash('sha256')
    .update(`${os.userInfo().username}\0${path.resolve(flexcrewHome)}`)
    .digest('hex')
    .slice(0, 16);
  if (platform === 'win32') return `\\\\.\\pipe\\flexcrew-chrome-bridge-${key}`;
  const preferred = path.join(flexcrewHome, 'browser', 'chrome-bridge.sock');
  if (Buffer.byteLength(preferred) > MAX_UNIX_SOCKET_PATH_BYTES) {
    return path.join(os.homedir(), `.flexcrew-bridge-${key}.sock`);
  }
  return preferred;
}
