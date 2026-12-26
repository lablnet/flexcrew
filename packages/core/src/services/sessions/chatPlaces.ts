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
import { nestWouldLoop, parseChatGroup } from './chatGroups.js';

export const CHAT_PLACE_LIMITS = { entries: 5000, nameChars: 255, folderChars: 2048 } as const;

export interface ChatPlace {
  /** The project folder the chat last worked in (the repository, for a chat in its own worktree). */
  folder?: string;
  /** The chat this one was forked from, or that started it as a nested chat. */
  parent?: string;
  /** Started by `parent` as a nested chat (not a fork). Such a chat cannot start nested chats itself. */
  nested?: true;
  /** A group the user put the chat in (`parseChatGroup`), shown as a heading within its project. */
  group?: string;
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

  /**
   * Remember that `child` came from `parent`: forked from it, or (`nested`) started by it as a
   * nested chat. A chat is never its own parent.
   */
  setParent(child: string, parent: string, options: { nested?: boolean } = {}): void {
    if (!isName(child) || !isName(parent) || child === parent) throw new Error('Invalid chat link.');
    const data = this.read();
    if (nestWouldLoop(child, parent, name => data[name]?.parent)) throw new Error('A chat cannot be nested under one of its own chats.');
    const nested = options.nested === true;
    if (data[child]?.parent === parent && !!data[child]?.nested === nested) return;
    const { nested: _was, ...rest } = data[child] ?? {};
    data[child] = { ...rest, parent, ...(nested ? { nested: true as const } : {}) };
    this.write(data);
  }

  /** The chat is listed on its own again. A nested chat stays marked: it still may not start nested chats. */
  clearParent(child: string): void {
    const data = this.read();
    if (!data[child]?.parent) return;
    const { parent: _gone, ...rest } = data[child];
    if (rest.folder || rest.nested || rest.group) data[child] = rest; else delete data[child];
    this.write(data);
  }

  /** Put a chat in a named group, or (null) take it out of its group. */
  setGroup(sessionName: string, group: string | null): void {
    if (!isName(sessionName)) throw new Error('Invalid chat name.');
    const parsed = parseChatGroup(group);
    if (!parsed.ok) throw new Error(parsed.reason);
    const data = this.read();
    if ((data[sessionName]?.group ?? null) === parsed.group) return;
    const { group: _was, ...rest } = data[sessionName] ?? {};
    const place: ChatPlace = parsed.group ? { ...rest, group: parsed.group } : rest;
    if (place.folder || place.parent || place.nested || place.group) data[sessionName] = place; else delete data[sessionName];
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
      // A nested chat stays marked: it still may not start nested chats of its own.
      if (rest.folder || rest.nested || rest.group) data[name] = rest; else delete data[name];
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
      const entry = value as { folder?: unknown; parent?: unknown; nested?: unknown; group?: unknown };
      const group = parseChatGroup(entry.group);
      const place: ChatPlace = {
        ...(isFolder(entry.folder) ? { folder: entry.folder } : {}),
        ...(isName(entry.parent) && entry.parent !== name ? { parent: entry.parent } : {}),
        ...(entry.nested === true ? { nested: true as const } : {}),
        ...(group.ok && group.group ? { group: group.group } : {}),
      };
      if (place.folder || place.parent || place.nested || place.group) places[name] = place;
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
