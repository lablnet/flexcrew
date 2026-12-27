import { describe, expect, it } from 'vitest';
import { folderFromMessage, pathsInText, type FolderProbe } from '../../../src/services/workspace/folderFromMessage.js';

/** A fake disk: the listed folders exist (compared without case on Windows), nothing else does. */
function probe(folders: string[], windows = true, home = 'C:\\Users\\me'): FolderProbe {
  const norm = (value: string) => (windows ? value.replace(/\//g, '\\').toLowerCase() : value).replace(/[\\/]+$/, '');
  return {
    windows,
    home,
    folder: candidate => folders.find(folder => norm(folder) === norm(candidate)) ?? null,
  };
}

describe('pathsInText', () => {
  it('finds bare and quoted absolute paths without trailing punctuation', () => {
    expect(pathsInText('Review H:\\code\\self\\apexevo, then run it.')).toEqual(['H:\\code\\self\\apexevo']);
    expect(pathsInText('look at "C:\\Program Files\\Tool" please')).toContain('C:\\Program Files\\Tool');
    expect(pathsInText('open ~/work/site and /srv/app.')).toEqual(['~/work/site', '/srv/app']);
  });

  it('ignores relative paths, web addresses and slashes inside words', () => {
    expect(pathsInText('see src/index.ts, https://example.com/x and and/or')).toEqual([]);
  });
});

describe('folderFromMessage', () => {
  const disk = probe(['H:\\code\\self\\apexevo', 'H:\\code', 'C:\\Users\\me']);

  it('takes the one existing folder the user named', () => {
    expect(folderFromMessage('Please review H:\\code\\self\\apexevo and install it', disk)).toBe('H:\\code\\self\\apexevo');
    expect(folderFromMessage('review h:/code/self/apexevo/', disk)).toBe('H:\\code\\self\\apexevo');
  });

  it('chooses nothing when two different folders are named', () => {
    expect(folderFromMessage('compare H:\\code\\self\\apexevo with H:\\code', disk)).toBeNull();
  });

  it('counts the same folder written twice once', () => {
    expect(folderFromMessage('H:\\code\\self\\apexevo and again "H:/code/self/apexevo"', disk)).toBe('H:\\code\\self\\apexevo');
  });

  it('never chooses a missing path, a file, a drive root or the home folder', () => {
    expect(folderFromMessage('read H:\\code\\self\\missing', disk)).toBeNull();
    expect(folderFromMessage('look in C:\\', probe(['C:\\']))).toBeNull();
    expect(folderFromMessage('my files are in C:\\Users\\me', disk)).toBeNull();
    expect(folderFromMessage('everything under /', probe(['/'], false, '/home/me'))).toBeNull();
  });

  it('expands ~ against the home folder', () => {
    const posix = probe(['/home/me/site'], false, '/home/me');
    expect(folderFromMessage('fix the build in ~/site', posix)).toBe('/home/me/site');
  });
});
