/**
 * Where each chat works and which chat it was forked from, kept outside the chat store so the
 * chat list can show a project with its chats under it. Chats themselves are stored in one place
 * for every folder, and a mode has only one "current folder", so without this record nothing says
 * which project an older chat belongs to.
 *
 * Only a pointer: a missing or damaged file reads as "nothing known", and a chat without an entry
 * is simply listed without a project.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { setAsideCorruptFile } from '../workspace/jsonFileStore.js';
import { writeFileAtomicSync } from '../../utils/atomicFile.js';

export const CHAT_PLACE_LIMITS = { entries: 5000, nameChars: 255, folderChars: 2048 } as const;

export interface ChatPlace {
  /** The project folder the chat last worked in (the repository, for a chat in its own worktree). */
  folder?: string;
  /** The chat this one was forked from. */
  parent?: string;
}

const isName = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= CHAT_PLACE_LIMITS.nameChars;

const isFolder = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= CHAT_PLACE_LIMITS.folderChars && path.isAbsolute(value);

export class ChatPlaceStore {
  constructor(private readonly file: string) {}

  get(sessionName: string): ChatPlace | null {
    return this.read()[sessionName] ?? null;
  }

  /** Every known chat, by name. */
  all(): Record<string, ChatPlace> {
    return { ...this.read() };
  }

  /** Remember the folder a chat works in. Writes nothing when it is already recorded. */
  setFolder(sessionName: string, folder: string): void {
    if (!isName(sessionName) || !isFolder(folder)) throw new Error('Invalid chat folder.');
    const data = this.read();
    if (data[sessionName]?.folder === folder) return;
    data[sessionName] = { ...data[sessionName], folder };
    this.write(data);
  }

  /** Remember that `child` was forked from `parent`. A chat is never its own parent. */
  setParent(child: string, parent: string): void {
    if (!isName(child) || !isName(parent) || child === parent) throw new Error('Invalid chat link.');
    const data = this.read();
    if (data[child]?.parent === parent) return;
    data[child] = { ...data[child], parent };
    this.write(data);
  }

  /** A chat was deleted: its entry goes, and chats forked from it are listed on their own again. */
  remove(sessionName: string): void {
    const data = this.read();
    let changed = false;
    if (sessionName in data) { delete data[sessionName]; changed = true; }
    for (const [name, place] of Object.entries(data)) {
      if (place.parent !== sessionName) continue;
      const { parent: _gone, ...rest } = place;
      if (rest.folder) data[name] = rest; else delete data[name];
      changed = true;
    }
    if (changed) this.write(data);
  }

  private read(): Record<string, ChatPlace> {
    const places: Record<string, ChatPlace> = Object.create(null);
    let text: string;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch {
      return places;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      // The next write would replace it: keep what was there.
      setAsideCorruptFile(this.file);
      return places;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return places;
    for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
      if (!isName(name) || !value || typeof value !== 'object') continue;
      const entry = value as { folder?: unknown; parent?: unknown };
      const place: ChatPlace = {
        ...(isFolder(entry.folder) ? { folder: entry.folder } : {}),
        ...(isName(entry.parent) && entry.parent !== name ? { parent: entry.parent } : {}),
      };
      if (place.folder || place.parent) places[name] = place;
    }
    return places;
  }

  private write(places: Record<string, ChatPlace>): void {
    // Insertion order is age: past the cap the oldest entries go, and those chats are listed without a project.
    const names = Object.keys(places);
    for (const name of names.slice(0, Math.max(0, names.length - CHAT_PLACE_LIMITS.entries))) delete places[name];
    writeFileAtomicSync(this.file, JSON.stringify(places, null, 2));
  }
}
