import * as fs from 'node:fs';
import * as path from 'node:path';

export interface WorktreeLink {
  /** Repository the chat's worktree belongs to. */
  repoRoot: string;
  /** The worktree folder. */
  path: string;
  /** Branch and start commit, kept here so a chat on a remote machine can show them without asking the machine. */
  branch?: string;
  baseCommit?: string;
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
    this.write({ ...this.read(), [sessionName]: { repoRoot: link.repoRoot, path: link.path, ...(link.branch ? { branch: link.branch } : {}), ...(link.baseCommit ? { baseCommit: link.baseCommit } : {}) } });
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
      // A folder on a remote machine is an absolute POSIX path, whatever this computer's rules are.
      const absolute = (value: string) => path.isAbsolute(value) || path.posix.isAbsolute(value);
      if (!absolute(link.repoRoot) || !absolute(link.path)) continue;
      links[sessionName] = {
        repoRoot: link.repoRoot, path: link.path,
        ...(typeof link.branch === 'string' && link.branch ? { branch: link.branch } : {}),
        ...(typeof link.baseCommit === 'string' && /^[0-9a-f]{7,64}$/.test(link.baseCommit) ? { baseCommit: link.baseCommit } : {}),
      };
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
