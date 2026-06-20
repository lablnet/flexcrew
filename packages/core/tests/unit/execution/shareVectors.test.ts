import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { validateNativeShares } from '../../../src/execution/hypermachine/NativeSharePolicy.js';

// The same vectors drive the Python guest agent (test_agent.py), so host and guest cannot drift apart.
const vectors = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../../../../native/hypermachine/tests/share-vectors.json'), 'utf8')) as {
  shares: Array<{ tag: string; guestPath: string; valid: boolean; note: string }>;
  overlaps: Array<{ guestPaths: string[]; valid: boolean; note: string }>;
};

const roots: string[] = [];
function directory(): string {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-vector-')));
  roots.push(root);
  return root;
}
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
const accepts = (shares: Parameters<typeof validateNativeShares>[0]) => { try { validateNativeShares(shares); return true; } catch { return false; } };

describe('shared host/guest share vectors', () => {
  it.each(vectors.shares)('$note: $tag $guestPath', ({ tag, guestPath, valid }) => {
    expect(accepts([{ tag, hostPath: directory(), guestPath, readOnly: false }])).toBe(valid);
  });

  it.each(vectors.overlaps)('overlap ($note)', ({ guestPaths, valid }) => {
    expect(accepts(guestPaths.map((guestPath, index) => ({ tag: `t${index}`, hostPath: directory(), guestPath, readOnly: false })))).toBe(valid);
  });
});
