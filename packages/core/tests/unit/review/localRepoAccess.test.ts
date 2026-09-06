import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { localRepoAccess } from '../../../src/services/remote/repoAccess.js';

describe('localRepoAccess.writeFileAtomic', () => {
  it.runIf(process.platform !== 'win32')('never writes through a link planted at the old fixed temporary name', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-'));
    const victim = path.join(dir, 'victim.txt');
    fs.writeFileSync(victim, 'keep');
    const target = path.join(dir, 'file.txt');
    fs.writeFileSync(target, 'old', { mode: 0o640 });
    fs.symlinkSync(victim, `${target}.${process.pid}.revert.tmp`);
    localRepoAccess.writeFileAtomic(target, Buffer.from('new'));
    expect(fs.readFileSync(target, 'utf8')).toBe('new');
    expect(fs.readFileSync(victim, 'utf8')).toBe('keep');
    expect(fs.statSync(target).mode & 0o777).toBe(0o640 & ~process.umask());
    expect(fs.readdirSync(dir).filter(name => name.endsWith('.tmp') && !fs.lstatSync(path.join(dir, name)).isSymbolicLink())).toEqual([]);
  });
});
