import * as fs from 'node:fs';
import * as path from 'node:path';

export interface WorktreeLink {
  /** Repository the chat's worktree belongs to. */
  repoRoot: string;
  /** The worktree folder. */
  path: string;
}

/**
 * Which chats work in a worktree, kept outside any repository so a chat finds its worktree again
 * no matter which folder is selected when it is reopened. Only a pointer: the worktree's own
 * record lives beside it in the repository. A missing or corrupt file means "no chats linked".
 */
export class WorktreeIndex {
  constructor(private readonly file: string) {}

  get(sessionName: string): WorktreeLink | null {
    return this.read()[sessionName] ?? null;
  }

  set(sessionName: string, link: WorktreeLink): void {
    this.write({ ...this.read(), [sessionName]: { repoRoot: link.repoRoot, path: link.path } });
  }

  remove(sessionName: string): void {
    const all = this.read();
    if (!(sessionName in all)) return;
    delete all[sessionName];
    this.write(all);
  }

  /** Every linked chat, for cleanup. */
  entries(): Array<{ sessionName: string } & WorktreeLink> {
    return Object.entries(this.read()).map(([sessionName, link]) => ({ sessionName, ...link }));
  }

  private read(): Record<string, WorktreeLink> {
    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return {};
    }
    const links: Record<string, WorktreeLink> = Object.create(null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return links;
    for (const [sessionName, value] of Object.entries(raw as Record<string, unknown>)) {
      const link = value as Partial<WorktreeLink> | null;
      if (!link || typeof link.repoRoot !== 'string' || typeof link.path !== 'string') continue;
      if (!path.isAbsolute(link.repoRoot) || !path.isAbsolute(link.path)) continue;
      links[sessionName] = { repoRoot: link.repoRoot, path: link.path };
    }
    return links;
  }

  private write(links: Record<string, WorktreeLink>): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(links, null, 2));
    fs.renameSync(temporary, this.file);
  }
}
