import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { acquireInstallLock, pruneVersions } from '../../../src/execution/hypermachine/InstallLock.js';

const roots: string[] = [];
const temporary = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-lock-')); roots.push(root); return root; };
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

describe('install lock', () => {
  it('rejects a concurrent installer while the owner is alive and releases cleanly', async () => {
    const root = temporary();
    const release = await acquireInstallLock(root, 'busy');
    await expect(acquireInstallLock(root, 'busy')).rejects.toThrow('busy');
    await release();
    await (await acquireInstallLock(root, 'busy'))();
  });

  it('reclaims a lock left behind by a crashed installer', async () => {
    const root = temporary();
    fs.mkdirSync(path.join(root, 'install.lock'));
    // pid 2^22+ is beyond any real pid_max, so the recorded owner cannot be alive.
    fs.writeFileSync(path.join(root, 'install.lock', 'owner.json'), JSON.stringify({ pid: 4_194_999, createdAt: Date.now() }));
    await (await acquireInstallLock(root, 'busy'))();
  });

  it('reports non-EEXIST failures as themselves instead of "in progress"', async () => {
    await expect(acquireInstallLock(path.join(temporary(), 'missing', 'root'), 'busy')).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('version pruning', () => {
  it('keeps the active version, ignores foreign entries and survives a failing removal', async () => {
    const root = temporary();
    for (const name of [uuid(1), uuid(2), uuid(3), 'not-a-version']) fs.mkdirSync(path.join(root, 'versions', name), { recursive: true });
    const removed: string[] = [];
    await pruneVersions(root, uuid(1), async id => { if (id === uuid(2)) throw new Error('busy'); removed.push(id); });
    expect(removed).toEqual([uuid(3)]);
    await pruneVersions(root, uuid(1));
    expect(fs.readdirSync(path.join(root, 'versions')).sort()).toEqual([uuid(1), 'not-a-version']);
  });
});
