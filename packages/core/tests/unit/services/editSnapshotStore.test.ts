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
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-snap-'));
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

  it('restores workspace files from snapshot', () => {
    workspace.writeFile('file.ts', 'changed\n');
    const id = store.capture('checkpoint', 'file.ts', workspace, 'restore-me');

    workspace.writeFile('file.ts', 'broken\n');
    const snapshot = store.load(id)!;
    store.applyRestore(snapshot, workspace);

    expect(workspace.readFile('file.ts')).toBe('changed\n');
  });

  it('deletes files when snapshot stored empty content', () => {
    const newPath = 'temp.ts';
    workspace.writeFile(newPath, 'temp\n');
    const id = store.capture('delete', newPath, workspace, 'del');

    const snapshot = store.load(id)!;
    snapshot.files[newPath] = '';
    store.applyRestore(snapshot, workspace);

    expect(fs.existsSync(workspace.resolve(newPath))).toBe(false);
  });

  it('prunes snapshots beyond the max limit', () => {
    for (let i = 0; i < 22; i++) {
      store.capture(`snap ${i}`, 'file.ts', workspace, `id-${i}`);
    }
    expect(store.list().length).toBeLessThanOrEqual(20);
  });
});