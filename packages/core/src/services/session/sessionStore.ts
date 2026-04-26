import * as fs from 'fs';
import * as path from 'path';
import { BaseMessage } from '@langchain/core/messages';
import { SessionMeta } from '../../types/session.js';
import { deserializeMessages, serializeMessages } from './messageSerializer.js';
import { getProjectStoreDir, getSessionsDir } from '../../paths/agentbuildPaths.js';

export class SessionStore {
  private root: string;
  private projectRoot: string;

  constructor(projectRoot: string) {
    this.projectRoot = path.resolve(projectRoot);
    this.root = getSessionsDir(this.projectRoot);
  }

  private sessionPath(name: string): string {
    const safe = name.replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(this.root, `${safe}.json`);
  }

  private lastSessionPath(): string {
    return path.join(getProjectStoreDir(this.projectRoot), 'last_session.txt');
  }

  ensureDir(): void {
    if (!fs.existsSync(this.root)) {
      fs.mkdirSync(this.root, { recursive: true });
    }
  }

  save(name: string, messages: BaseMessage[]): void {
    this.ensureDir();
    const payload = {
      name,
      updatedAt: new Date().toISOString(),
      messages: serializeMessages(messages),
    };
    fs.writeFileSync(this.sessionPath(name), JSON.stringify(payload, null, 2), { encoding: 'utf-8' });
    fs.writeFileSync(this.lastSessionPath(), name, { encoding: 'utf-8' });
  }

  load(name: string): BaseMessage[] | null {
    const filePath = this.sessionPath(name);
    if (!fs.existsSync(filePath)) return null;

    try {
      const raw = fs.readFileSync(filePath, { encoding: 'utf-8' });
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.messages)) return null;
      return deserializeMessages(parsed.messages);
    } catch {
      return null;
    }
  }

  list(): SessionMeta[] {
    this.ensureDir();
    const files = fs.readdirSync(this.root).filter(f => f.endsWith('.json'));
    const out: SessionMeta[] = [];

    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(this.root, file), { encoding: 'utf-8' });
        const parsed = JSON.parse(raw);
        out.push({
          name: parsed.name || file.replace('.json', ''),
          updatedAt: parsed.updatedAt || '',
          messageCount: Array.isArray(parsed.messages) ? parsed.messages.length : 0,
        });
      } catch {
        // skip corrupt files
      }
    }

    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getLastSessionName(): string | null {
    const p = this.lastSessionPath();
    if (!fs.existsSync(p)) return null;
    try {
      return fs.readFileSync(p, { encoding: 'utf-8' }).trim() || null;
    } catch {
      return null;
    }
  }
}