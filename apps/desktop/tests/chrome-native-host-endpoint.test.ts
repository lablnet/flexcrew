import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveChromeBridgeSocketPath } from '@flexcrew/core/services/browser/chromeBridgeProtocol.js';
// @ts-expect-error -- plain ESM module shipped with the Chrome extension; it has no type declarations.
import { chromeBridgeSocketPath } from '../../../native/chrome-extension/native-host-endpoint.mjs';

/**
 * The native host cannot import core, so it duplicates the endpoint rule. If these
 * drift apart, the host connects to a socket nobody listens on.
 */
describe('native host bridge endpoint', () => {
  const homes = [
    path.join(os.homedir(), '.flexcrew'),
    path.join(os.tmpdir(), 'flexcrew home with spaces'),
    path.join(os.tmpdir(), 'x'.repeat(120)),
    './relative-home',
  ];

  for (const platform of ['darwin', 'linux', 'win32'] as const) {
    it(`matches core on ${platform}`, () => {
      for (const home of homes) {
        expect(chromeBridgeSocketPath(home, platform)).toBe(resolveChromeBridgeSocketPath(home, platform));
      }
    });
  }

  it('falls back to a short path when the preferred socket path is too long', () => {
    const long = chromeBridgeSocketPath(path.join(os.tmpdir(), 'x'.repeat(120)), 'darwin') as string;
    expect(Buffer.byteLength(long)).toBeLessThanOrEqual(100);
    expect(path.basename(long)).toMatch(/^\.flexcrew-bridge-[0-9a-f]{16}\.sock$/);
  });
});
