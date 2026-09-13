import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listFolderContents } from '../../../src/services/cowork/coworkProjectStore.js';

let base: string;
beforeEach(() => { base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-list-'))); });
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

describe.runIf(process.platform !== 'win32')('listFolderContents and symlinks', () => {
  it('lists a real subfolder but not a folder outside the root reached through a symlink', () => {
    const root = path.join(base, 'root');
    const outside = path.join(base, 'outside');
    fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(root, 'sub', 'a.txt'), 'a');
    fs.writeFileSync(path.join(outside, 'secret.txt'), 's');
    fs.symlinkSync(outside, path.join(root, 'link'));
    expect(listFolderContents(root, 'sub').map(entry => entry.name)).toEqual(['a.txt']);
    expect(listFolderContents(root, 'link')).toEqual([]);
    expect(listFolderContents(root, '../outside')).toEqual([]);
  });
});
