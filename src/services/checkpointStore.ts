import * as fs from 'fs';
import * as path from 'path';
import { BaseMessage } from '@langchain/core/messages';
import { Checkpoint, CheckpointMeta } from '../types/checkpoint.js';
import { serializeMessages } from './messageSerializer.js';
import { deserializeMessages } from './messageSerializer.js';
import { Workspace } from '../workspace/Workspace.js';

const MAX_CHECKPOINTS = 20;

export class CheckpointStore {
  private dir: string;

  constructor(projectRoot: string) {
    this.dir = path.join(projectRoot, '.agentbuild', 'checkpoints');
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.dir)) {
      fs.mkdirSync(this.dir, { recursive: true });
    }
  }

  capture(label: string, messages: BaseMessage[], filePath: string, workspace: Workspace): string {
    this.ensureDir();
    const id = `${Date.now()}`;
    const files: Record<string, string> = {};

    if (filePath) {
      try {
        const content = workspace.readFile(filePath);
        if (!content.startsWith('[ERROR]')) {
          files[filePath] = content;
        }
      } catch {
        // file may not exist yet (new write)
        files[filePath] = '';
      }
    }

    const checkpoint: Checkpoint = {
      id,
      label,
      createdAt: new Date().toISOString(),
      messages: serializeMessages(messages),
      files,
    };

    fs.writeFileSync(path.join(this.dir, `${id}.json`), JSON.stringify(checkpoint, null, 2), { encoding: 'utf-8' });
    this.pruneOld();
    return id;
  }

  list(): CheckpointMeta[] {
    this.ensureDir();
    return fs.readdirSync(this.dir)
      .filter(f => f.endsWith('.json'))
      .map(f => {
        try {
          const raw = fs.readFileSync(path.join(this.dir, f), { encoding: 'utf-8' });
          const cp = JSON.parse(raw) as Checkpoint;
          return {
            id: cp.id,
            label: cp.label,
            createdAt: cp.createdAt,
            fileCount: Object.keys(cp.files || {}).length,
          };
        } catch {
          return null;
        }
      })
      .filter((m): m is CheckpointMeta => m !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  load(id: string): Checkpoint | null {
    const filePath = path.join(this.dir, `${id}.json`);
    if (!fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, { encoding: 'utf-8' })) as Checkpoint;
    } catch {
      return null;
    }
  }

  restoreLatest(): Checkpoint | null {
    const list = this.list();
    if (list.length === 0) return null;
    return this.load(list[0].id);
  }

  applyRestore(checkpoint: Checkpoint, workspace: Workspace): BaseMessage[] {
    for (const [relPath, content] of Object.entries(checkpoint.files)) {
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
    return deserializeMessages(checkpoint.messages);
  }

  private pruneOld(): void {
    const files = fs.readdirSync(this.dir)
      .filter(f => f.endsWith('.json'))
      .map(f => ({ name: f, mtime: fs.statSync(path.join(this.dir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);

    for (const old of files.slice(MAX_CHECKPOINTS)) {
      try {
        fs.unlinkSync(path.join(this.dir, old.name));
      } catch {
        // ignore
      }
    }
  }
}