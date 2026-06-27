import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { EditSnapshotStore } from '../../../src/services/agent/editSnapshotStore.js';
import { Workspace } from '../../../src/workspace/Workspace.js';

describe('EditSnapshotStore', () => {
  let tmpDir: string;
  let workspace: Workspace;
  let store: EditSnapshotStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-snap-'));
    fs.writeFileSync(path.join(tmpDir, 'file.ts'), 'original\n', { encoding: 'utf-8' });
    workspace = new Workspace(tmpDir, false);
    store = new EditSnapshotStore(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('captures file content before edits', () => {
    const id = store.capture('before edit', 'file.ts', workspace, 'snap-1');
    expect(id).toBe('snap-1');

    const loaded = store.load('snap-1');
    expect(loaded?.label).toBe('before edit');
    expect(loaded?.files['file.ts']).toBe('original\n');
  });

  it('lists snapshots with metadata', () => {
    store.capture('first', 'file.ts', workspace, 'a');
    store.capture('second', 'file.ts', workspace, 'b');

    const list = store.list();
    expect(list).toHaveLength(2);
    const byId = Object.fromEntries(list.map((s) => [s.id, s]));
    expect(byId.b?.fileCount).toBe(1);
    expect(byId.a?.fileCount).toBe(1);
  });

  it('captures multiple files under one checkpoint', () => {
    workspace.writeFile('second.ts', 'second original\n');
    const id = store.capture('before batch', ['file.ts', 'second.ts'], workspace, 'batch');
    expect(store.load(id)?.files).toEqual({
      'file.ts': 'original\n',
      'second.ts': 'second original\n',
    });
  });

  it('restores workspace files from snapshot', () => {
    workspace.writeFile('file.ts', 'changed\n');
    const id = store.capture('checkpoint', 'file.ts', workspace, 'restore-me');

    workspace.writeFile('file.ts', 'broken\n');
    const snapshot = store.load(id)!;
    store.applyRestore(snapshot, workspace);

    expect(workspace.readFile('file.ts')).toBe('changed\n');
  });

  it('restores an empty file and removes a file created after the snapshot', () => {
    workspace.writeFile('empty.css', '');
    const id = store.capture('before edits', ['empty.css', 'new.css'], workspace, 'mixed');
    workspace.writeFile('empty.css', 'filled');
    workspace.writeFile('new.css', 'created');
    store.applyRestore(store.load(id)!, workspace);

    expect(fs.readFileSync(workspace.resolve('empty.css'), 'utf8')).toBe('');
    expect(fs.existsSync(workspace.resolve('new.css'))).toBe(false);
  });

  it('keeps the earliest preimage for each path at the same graph checkpoint', () => {
    store.captureContents('first', new Map([['file.ts', 'original']]), 'same');
    store.captureContents('second', new Map([['file.ts', 'later'], ['new.ts', null]]), 'same');
    expect(store.load('same')).toMatchObject({
      files: { 'file.ts': 'original' },
      missingFiles: ['new.ts'],
    });
  });

  it('prunes snapshots beyond the max limit', () => {
    for (let i = 0; i < 22; i++) {
      store.capture(`snap ${i}`, 'file.ts', workspace, `id-${i}`);
    }
    expect(store.list().length).toBeLessThanOrEqual(20);
  });
});
