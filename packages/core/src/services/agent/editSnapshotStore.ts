import * as fs from 'fs';
import * as path from 'path';
import { CheckpointMeta } from '../../types/checkpoint.js';
import { Workspace } from '../../workspace/Workspace.js';
import { getEditCheckpointsDir } from '../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../workspace/jsonFileStore.js';

/** Snapshots kept per project folder; older ones are dropped. */
export const MAX_SNAPSHOTS = 20;

export interface EditSnapshot {
  id: string;
  graphCheckpointId?: string;
  label: string;
  createdAt: string;
  files: Record<string, string>;
  missingFiles?: string[];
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
    target: string | readonly string[],
    workspace: Workspace,
    graphCheckpointId?: string
  ): string {
    const previous = new Map<string, string | null>();
    const targets = typeof target === 'string' ? [target] : target;
    for (const filePath of targets) {
      if (!filePath) continue;
      try {
        if (workspace.isIgnored(filePath)) continue;
        const stat = fs.lstatSync(workspace.resolve(filePath), { throwIfNoEntry: false });
        if (!stat) {
          previous.set(filePath, null);
          continue;
        }
        if (!stat.isFile()) continue;
        const content = fs.readFileSync(workspace.resolve(filePath), 'utf8');
        previous.set(filePath, content);
      } catch {
        // Unreadable files have no reliable restore state.
      }
    }

    return this.captureContents(label, previous, graphCheckpointId);
  }

  /** Save the observed preimages of files that were actually changed. */
  captureContents(
    label: string,
    previous: ReadonlyMap<string, string | null>,
    graphCheckpointId?: string,
  ): string {
    this.ensureDir();
    const id = graphCheckpointId || `${Date.now()}`;
    const existing = graphCheckpointId ? this.load(id) : null;
    const files: Record<string, string> = Object.create(null);
    const missingFiles = new Set(existing?.missingFiles);
    for (const [filename, content] of Object.entries(existing?.files ?? {})) {
      if (existing?.missingFiles === undefined && content === '') missingFiles.add(filename);
      else files[filename] = content;
    }
    for (const [filename, content] of previous) {
      if (Object.hasOwn(files, filename) || missingFiles.has(filename)) continue;
      if (content === null) missingFiles.add(filename);
      else files[filename] = content;
    }

    const snapshot: EditSnapshot = {
      id,
      graphCheckpointId,
      label,
      createdAt: new Date().toISOString(),
      files,
      missingFiles: [...missingFiles],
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
          fileCount: Object.keys(snap.files || {}).length + (snap.missingFiles?.length ?? 0),
        };
      })
      .filter((m): m is CheckpointMeta => m !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Every stored snapshot with its file contents, oldest first. */
  all(): EditSnapshot[] {
    this.ensureDir();
    return fs.readdirSync(this.dir)
      .filter(f => f.endsWith('.json'))
      .map(f => readJsonFile<EditSnapshot | null>(path.join(this.dir, f), null))
      .filter((snap): snap is EditSnapshot => !!snap && typeof snap.createdAt === 'string')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  load(id: string): EditSnapshot | null {
    const filePath = path.join(this.dir, `${id}.json`);
    return readJsonFile<EditSnapshot | null>(filePath, null);
  }

  applyRestore(snapshot: EditSnapshot, workspace: Workspace): void {
    const missing = [...(snapshot.missingFiles ?? [])];
    for (const [relPath, content] of Object.entries(snapshot.files)) {
      if (snapshot.missingFiles === undefined && content === '') {
        missing.push(relPath);
      } else {
        workspace.writeFile(relPath, content);
      }
    }
    for (const relPath of missing) {
      try {
        if (workspace.isIgnored(relPath)) continue;
        const full = workspace.resolve(relPath);
        if (fs.lstatSync(full, { throwIfNoEntry: false })?.isFile()) fs.unlinkSync(full);
      } catch {
        // Rewind continues when an individual path cannot be restored.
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
