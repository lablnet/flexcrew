import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chooseFolders, findChatFolders, projectFolderOf, scanThreadNames, threadNamesIn } from '../../../src/services/sessions/chatPlaceBackfill.js';

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-backfill-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

/** A state file as the file checkpointer writes it. */
const stateFile = (name: string, threads: string[], padding = 0) => {
  const writes: Record<string, unknown> = {};
  for (const thread of threads) writes[JSON.stringify([thread, '', 'id-1'])] = { filler: 'x'.repeat(padding) };
  const file = path.join(dir, name);
  fs.writeFileSync(file, JSON.stringify({ storage: Object.fromEntries(threads.map(thread => [thread, {}])), writes }));
  return file;
};

describe('threadNamesIn', () => {
  it('reads chat names from thread keys and nothing from ordinary text', () => {
    const text = JSON.stringify({ writes: { [JSON.stringify(['code-1', '', 'abc'])]: 1, [JSON.stringify(['cowork-p1', '', 'def'])]: 2 }, note: 'a ["code-9","x"] in a message' });
    expect(threadNamesIn(text)).toEqual(['code-1', 'cowork-p1']);
  });
});

describe('scanThreadNames', () => {
  it('finds only the wanted names, also across chunk boundaries of a large file', async () => {
    const threads = Array.from({ length: 40 }, (_, index) => `code-${index}`);
    const file = stateFile('big.json', threads, 120_000);
    expect(fs.statSync(file).size).toBeGreaterThan(3 << 20);
    const found = await scanThreadNames(file, new Set(['code-0', 'code-17', 'code-39', 'code-99']));
    expect([...found].sort()).toEqual(['code-0', 'code-17', 'code-39']);
  });

  it('finds nothing in a missing file', async () => {
    expect((await scanThreadNames(path.join(dir, 'none.json'), new Set(['code-1']))).size).toBe(0);
  });
});

describe('projectFolderOf', () => {
  it('maps a worktree to its repository and leaves other folders alone', () => {
    expect(projectFolderOf('/work/shop/.flexcrew/worktrees/code-1')).toBe('/work/shop');
    expect(projectFolderOf('/work/shop/.worktrees/x')).toBe('/work/shop');
    expect(projectFolderOf('/work/shop')).toBe('/work/shop');
  });
});

describe('chooseFolders', () => {
  it('gives a chat the project used most recently', () => {
    expect(chooseFolders([
      { folder: '/old', updatedAt: '2026-01-01', names: ['code-1', 'code-2'] },
      { folder: '/new', updatedAt: '2026-02-01', names: ['code-1'] },
    ])).toEqual({ 'code-1': '/new', 'code-2': '/old' });
  });
});

describe('findChatFolders', () => {
  it('reads project stores, skipping ignored and missing folders', async () => {
    const shop = fs.mkdtempSync(path.join(dir, 'shop-'));
    const app = fs.mkdtempSync(path.join(dir, 'app-'));
    const source = {
      stores: () => [
        { projectRoot: shop, updatedAt: '2026-02-01', stateFile: stateFile('shop.json', ['code-1', 'code-x']) },
        { projectRoot: app, updatedAt: '2026-03-01', stateFile: stateFile('app.json', ['code-1', 'code-2']) },
        { projectRoot: path.join(dir, 'gone'), updatedAt: '2026-04-01', stateFile: stateFile('gone.json', ['code-3']) },
      ],
      ignore: (folder: string) => folder === app,
      isDirectory: (folder: string) => fs.existsSync(folder),
    };
    expect(await findChatFolders(new Set(['code-1', 'code-2', 'code-3']), source)).toEqual({ 'code-1': shop });
    expect(await findChatFolders(new Set(), source)).toEqual({});
  });
});
