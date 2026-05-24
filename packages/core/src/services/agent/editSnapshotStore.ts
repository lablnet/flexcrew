import * as fs from 'fs';
import * as path from 'path';
import { CheckpointMeta } from '../../types/checkpoint.js';
import { Workspace } from '../../workspace/Workspace.js';
import { getEditCheckpointsDir } from '../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../workspace/jsonFileStore.js';

const MAX_SNAPSHOTS = 20;

interface EditSnapshot {
  id: string;
  graphCheckpointId?: string;
  label: string;
  createdAt: string;
  files: Record<string, string>;
}

/**
 * File-content snapshots captured before edits. Conversation state is restored
 * via LangGraph's checkpointer; this store handles workspace file rollback.
 */
export class EditSnapshotStore {
  private dir: string;

  constructor(projectRoot: string) {
    this.dir = getEditCheckpointsDir(projectRoot);
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.dir)) {
      fs.mkdirSync(this.dir, { recursive: true });
    }
  }

  capture(
    label: string,
    filePath: string,
    workspace: Workspace,
    graphCheckpointId?: string
  ): string {
    this.ensureDir();
    const id = graphCheckpointId || `${Date.now()}`;
    const files: Record<string, string> = {};

    if (filePath) {
      try {
        const content = workspace.readFile(filePath);
        if (!content.startsWith('[ERROR]')) {
          files[filePath] = content;
        }
      } catch {
        files[filePath] = '';
      }
    }

    const snapshot: EditSnapshot = {
      id,
      graphCheckpointId,
      label,
      createdAt: new Date().toISOString(),
      files,
    };

    writeJsonFile(path.join(this.dir, `${id}.json`), snapshot);
    this.pruneOld();
    return id;
  }

  list(): CheckpointMeta[] {
    this.ensureDir();
    return fs.readdirSync(this.dir)
      .filter(f => f.endsWith('.json'))
      .map(f => {
        const snap = readJsonFile<EditSnapshot | null>(path.join(this.dir, f), null);
        if (!snap) return null;
        return {
          id: snap.id,
          label: snap.label,
          createdAt: snap.createdAt,
          fileCount: Object.keys(snap.files || {}).length,
        };
      })
      .filter((m): m is CheckpointMeta => m !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  load(id: string): EditSnapshot | null {
    const filePath = path.join(this.dir, `${id}.json`);
    return readJsonFile<EditSnapshot | null>(filePath, null);
  }

  applyRestore(snapshot: EditSnapshot, workspace: Workspace): void {
    for (const [relPath, content] of Object.entries(snapshot.files)) {
      if (content === '') {
        try {
          const full = workspace.resolve(relPath);
          if (fs.existsSync(full)) fs.unlinkSync(full);
        } catch {
          // ignore
        }
      } else {
        workspace.writeFile(relPath, content);
      }
    }
  }

  private pruneOld(): void {
    const files = fs.readdirSync(this.dir)
      .filter(f => f.endsWith('.json'))
      .map(f => ({ name: f, mtime: fs.statSync(path.join(this.dir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);

    for (const old of files.slice(MAX_SNAPSHOTS)) {
      try {
        fs.unlinkSync(path.join(this.dir, old.name));
      } catch {
        // ignore
      }
    }
  }
}