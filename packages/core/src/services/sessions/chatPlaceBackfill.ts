/**
 * Finds the project folder of chats that ran before `chatPlaces.ts` existed. Every project folder
 * has a store of its own (`~/.flexcrew/projects/<slug>/`) whose saved graph state is keyed by chat
 * name, so "this chat's name is a thread in that project's state" says the chat worked there.
 *
 * Those state files can be hundreds of megabytes, so they are never parsed: the text is streamed
 * and searched for the one shape a thread key has. Only names the caller asks about are returned.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

/** A write key of the file checkpointer as it appears in the JSON text: `"[\"<chat>\",\"\",\"<id>\"]"`. */
const THREAD_KEY = /\[\\"([A-Za-z0-9][A-Za-z0-9._-]{0,254})\\",\\"\\",\\"/g;
/** Longer than any key, so a key cut by a chunk boundary is seen whole in the next search. */
const OVERLAP = 400;

/** Chat names that appear as thread keys in a piece of the state file's text. */
export function threadNamesIn(text: string): string[] {
  return [...text.matchAll(THREAD_KEY)].map(match => match[1]!);
}

/** The wanted chat names that are threads in a state file. A file that cannot be read has none. */
export async function scanThreadNames(file: string, wanted: ReadonlySet<string>): Promise<Set<string>> {
  const found = new Set<string>();
  let tail = '';
  try {
    for await (const chunk of fs.createReadStream(file, { encoding: 'utf8', highWaterMark: 1 << 20 })) {
      const text = tail + (chunk as string);
      for (const name of threadNamesIn(text)) if (wanted.has(name)) found.add(name);
      tail = text.slice(-OVERLAP);
    }
  } catch {
    // Unreadable or gone: what was found so far stands.
  }
  return found;
}

/** A chat that worked in its own worktree belongs to the repository the worktree was made in. */
export function projectFolderOf(root: string): string {
  const cut = root.replace(/\\/g, '/').search(/\/\.(flexcrew\/worktrees|worktrees)\/[^/]+\/?$/);
  return cut > 0 ? root.slice(0, cut) : root;
}

export interface ScannedStore {
  /** The project folder the store belongs to. */
  folder: string;
  updatedAt: string;
  /** Chats found in its saved state. */
  names: Iterable<string>;
}

/** One folder per chat: the project that was used most recently wins when a chat ran in several. */
export function chooseFolders(stores: readonly ScannedStore[]): Record<string, string> {
  const folders: Record<string, string> = Object.create(null);
  for (const store of [...stores].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    for (const name of store.names) folders[name] ??= store.folder;
  }
  return folders;
}

export interface BackfillSource {
  /** Project stores: the folder each belongs to, when it was last used, and its state file. */
  stores(): Array<{ projectRoot: string; updatedAt: string; stateFile: string }>;
  /** Folders that must not count as a project (the app's own folder). */
  ignore(folder: string): boolean;
  isDirectory(folder: string): boolean;
}

/** The project folder of each wanted chat that can be found. Folders that no longer exist are left out. */
export async function findChatFolders(wanted: ReadonlySet<string>, source: BackfillSource): Promise<Record<string, string>> {
  if (wanted.size === 0) return {};
  const scanned: ScannedStore[] = [];
  for (const store of source.stores()) {
    const folder = projectFolderOf(path.resolve(store.projectRoot));
    if (source.ignore(folder) || !source.isDirectory(folder)) continue;
    const names = await scanThreadNames(store.stateFile, wanted);
    if (names.size) scanned.push({ folder, updatedAt: store.updatedAt, names });
  }
  return chooseFolders(scanned);
}
