import { describe, expect, it } from 'vitest';
import { MAX_OPEN_FILES, NO_FILES, activateFile, closeFile, onlyFile, openFile, tabLabels, withDirty } from './openFiles.js';

describe('open files', () => {
  it('adds a file as the front tab and brings an open one forward instead of duplicating it', () => {
    let state = openFile(NO_FILES, '/p/a.ts');
    state = openFile(state, '/p/b.ts');
    expect(state).toEqual({ paths: ['/p/a.ts', '/p/b.ts'], active: '/p/b.ts' });
    expect(openFile(state, '/p/a.ts')).toEqual({ paths: ['/p/a.ts', '/p/b.ts'], active: '/p/a.ts' });
    expect(openFile(state, '/p/b.ts')).toBe(state);
    expect(openFile(state, '')).toBe(state);
  });

  it('closes the oldest tab that is not in front when there are too many', () => {
    let state = NO_FILES;
    for (let i = 0; i < MAX_OPEN_FILES + 2; i += 1) state = openFile(state, `/p/f${i}.ts`);
    expect(state.paths).toHaveLength(MAX_OPEN_FILES);
    expect(state.paths[0]).toBe('/p/f2.ts');
    expect(state.active).toBe(`/p/f${MAX_OPEN_FILES + 1}.ts`);
  });

  it('closes a tab: the next comes forward, at the end the previous, and the last leaves nothing', () => {
    const three = { paths: ['/a', '/b', '/c'], active: '/b' };
    expect(closeFile(three, '/b')).toEqual({ paths: ['/a', '/c'], active: '/c' });
    expect(closeFile({ ...three, active: '/c' }, '/c')).toEqual({ paths: ['/a', '/b'], active: '/b' });
    expect(closeFile(three, '/a')).toEqual({ paths: ['/b', '/c'], active: '/b' });
    expect(closeFile(onlyFile('/a'), '/a')).toEqual(NO_FILES);
    expect(closeFile(three, '/zzz')).toBe(three);
  });

  it('activates only an open file', () => {
    const state = { paths: ['/a', '/b'], active: '/a' };
    expect(activateFile(state, '/b').active).toBe('/b');
    expect(activateFile(state, '/nope')).toBe(state);
    expect(activateFile(state, '/a')).toBe(state);
  });

  it('names tabs by file name, adding the folder only where names collide', () => {
    expect(tabLabels(['/p/a.ts', '/p/b.ts'])).toEqual({ '/p/a.ts': 'a.ts', '/p/b.ts': 'b.ts' });
    expect(tabLabels(['/p/x/index.ts', '/p/y/index.ts', '/p/z.ts'])).toEqual({ '/p/x/index.ts': 'x/index.ts', '/p/y/index.ts': 'y/index.ts', '/p/z.ts': 'z.ts' });
    expect(tabLabels(['C:\\p\\a.ts'])).toEqual({ 'C:\\p\\a.ts': 'a.ts' });
  });

  it('tracks unsaved files without repeating them', () => {
    let dirty: readonly string[] = [];
    dirty = withDirty(dirty, '/a', true);
    expect(withDirty(dirty, '/a', true)).toBe(dirty);
    dirty = withDirty(dirty, '/b', true);
    expect(withDirty(dirty, '/a', false)).toEqual(['/b']);
  });
});
