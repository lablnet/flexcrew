import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isInsideFolder } from './pathContainment.js';

let base: string;
beforeEach(() => { base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-inside-'))); });
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

describe('isInsideFolder', () => {
  it('accepts the folder, a folder inside it and one that does not exist yet, and refuses outside and ..', () => {
    const root = path.join(base, 'root');
    fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
    expect(isInsideFolder(root, root)).toBe(true);
    expect(isInsideFolder(root, path.join(root, 'sub'))).toBe(true);
    expect(isInsideFolder(root, path.join(root, 'new', 'deeper'))).toBe(true);
    expect(isInsideFolder(root, path.join(base, 'other'))).toBe(false);
    expect(isInsideFolder(root, path.join(root, '..', 'other'))).toBe(false);
    expect(isInsideFolder(path.join(base, 'missing-root'), root)).toBe(false);
  });
  it.runIf(process.platform !== 'win32')('refuses a symlink inside the folder that leads out of it', () => {
    const root = path.join(base, 'root');
    const outside = path.join(base, 'outside');
    fs.mkdirSync(root);
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(root, 'link'));
    expect(isInsideFolder(root, path.join(root, 'link'))).toBe(false);
    expect(isInsideFolder(root, path.join(root, 'link', 'new'))).toBe(false);
  });
  it.runIf(process.platform !== 'win32')('refuses a broken symlink that points out of the folder, and accepts a name that only starts with two dots', () => {
    const root = path.join(base, 'root');
    fs.mkdirSync(root);
    fs.symlinkSync(path.join(base, 'outside-missing'), path.join(root, 'dangling'));
    expect(isInsideFolder(root, path.join(root, 'dangling'))).toBe(false);
    expect(isInsideFolder(root, path.join(root, 'dangling', 'new'))).toBe(false);
    expect(isInsideFolder(root, path.join(root, '..foo'))).toBe(true);
  });
});
