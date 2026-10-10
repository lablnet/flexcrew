/**
 * Memory the agent writes itself: small notes it keeps between chats of one project, such as a
 * correction the user made, a standing preference, or a fact about the project the code does not
 * show. One note per file, with front matter, under the project's private store
 * (`~/.flexcrew/projects/<project>/memory/`), never inside the repository.
 *
 * Only the index (name, type and one line per note) is put into the context each turn; a note's
 * text is read on demand. Everything is bounded, a note that looks like a secret is refused, and
 * what is read back is the agent's own earlier writing: data, not an instruction from the user.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getFlexCrewHome, getProjectStoreDir } from '../../paths/flexcrewPaths.js';
import { writeFileAtomicSync } from '../../utils/atomicFile.js';

export const MEMORY_TYPES = ['user', 'feedback', 'project', 'reference'] as const;
export type MemoryType = (typeof MEMORY_TYPES)[number];

export interface MemoryNote {
  /** Lower-case slug; also the file name. */
  name: string;
  /** One line used to decide whether the note is relevant. */
  description: string;
  type: MemoryType;
  /** The fact itself. */
  content: string;
  /** When it was last written, as an ISO time. */
  updatedAt: string;
}

export const MEMORY_LIMITS = {
  /** Notes kept per project; saving a new one beyond this is refused until one is deleted. */
  notes: 100,
  descriptionChars: 200,
  contentChars: 2_000,
  /** Notes listed in the per-turn index (the most recently written). */
  indexed: 40,
  fileBytes: 16_000,
} as const;

const NAME = /^[a-z0-9][a-z0-9-]{0,49}$/;

/**
 * Text that looks like a credential. Memory is plain text on disk that is sent to the model again
 * in later chats, so secrets do not belong in it.
 */
const SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:sk|pk|rk)[-_](?:live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{20,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/,
  /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*\S{6,}/i,
];

export function looksLikeSecret(text: string): boolean {
  return SECRET_PATTERNS.some((pattern) => pattern.test(text));
}

export type MemoryInput = Pick<MemoryNote, 'name' | 'description' | 'type' | 'content'>;

/**
 * Check a note before it is saved. Returns the cleaned note, or the reason it is refused.
 *
 * @param input What the agent wants to save
 */
export function validateMemory(input: { name: string; description: string; type: string; content: string }): { ok: true; note: MemoryInput } | { ok: false; reason: string } {
  const name = input.name.trim().toLowerCase();
  const description = input.description.replace(/\s+/g, ' ').trim();
  const content = input.content.trim();
  if (!NAME.test(name)) return { ok: false, reason: 'Use a short name of lower-case letters, digits and dashes (for example "tests-use-vitest").' };
  if (!(MEMORY_TYPES as readonly string[]).includes(input.type)) return { ok: false, reason: `The type must be one of: ${MEMORY_TYPES.join(', ')}.` };
  if (!description || description.length > MEMORY_LIMITS.descriptionChars) return { ok: false, reason: `Give a one-line description of up to ${MEMORY_LIMITS.descriptionChars} characters.` };
  if (!content || content.length > MEMORY_LIMITS.contentChars) return { ok: false, reason: `The note must have text, up to ${MEMORY_LIMITS.contentChars} characters. Keep one fact per note.` };
  // The name is checked too: it is stored and listed like the rest.
  if (looksLikeSecret(`${input.name}\n${description}\n${content}`)) return { ok: false, reason: 'This looks like a password, key or token. Secrets are never saved to memory.' };
  return { ok: true, note: { name, description, type: input.type as MemoryType, content } };
}

function serialize(note: MemoryNote): string {
  return `---\nname: ${note.name}\ndescription: ${JSON.stringify(note.description)}\ntype: ${note.type}\nupdated: ${note.updatedAt}\n---\n${note.content}\n`;
}

/** A header value as it was written: the description is a JSON string, so any text survives the round trip. */
function headerValue(header: string, key: string): string {
  const prefix = `${key}: `;
  const raw = header.split(/\r?\n/).find((line) => line.startsWith(prefix))?.slice(prefix.length).trim() ?? '';
  if (!raw.startsWith('"')) return raw;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

/** Read a note this store wrote. The header ends at the first `---` line; the note's own text may contain more. */
function parse(fileName: string, text: string): MemoryNote | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (!match) return null;
  const [, header, body] = match;
  const name = fileName.replace(/\.md$/i, '');
  const type = headerValue(header, 'type');
  const description = headerValue(header, 'description').replace(/\s+/g, ' ').trim();
  const content = body.trim();
  if (!NAME.test(name) || !(MEMORY_TYPES as readonly string[]).includes(type) || !description || !content) return null;
  return {
    name,
    description: description.slice(0, MEMORY_LIMITS.descriptionChars),
    type: type as MemoryType,
    content: content.slice(0, MEMORY_LIMITS.contentChars),
    updatedAt: headerValue(header, 'updated'),
  };
}

/** The notes of one project. Reads never throw: a missing folder is empty and a damaged file is skipped. */
export class AgentMemoryStore {
  constructor(private readonly dir: string, private readonly now: () => Date = () => new Date()) {}

  private fileOf(name: string): string {
    return path.join(this.dir, `${name}.md`);
  }

  /** Every note, most recently written first. */
  list(): MemoryNote[] {
    let names: string[];
    try {
      names = fs.readdirSync(this.dir).filter((name) => name.endsWith('.md'));
    } catch {
      return [];
    }
    const notes: MemoryNote[] = [];
    for (const name of names) {
      try {
        const file = path.join(this.dir, name);
        const stat = fs.lstatSync(file);
        // Only real files written here: a link could point at any file on the computer.
        if (!stat.isFile() || stat.size > MEMORY_LIMITS.fileBytes) continue;
        const note = parse(name, fs.readFileSync(file, 'utf8'));
        if (note) notes.push(note);
      } catch {
        // One unreadable file must not hide the others.
      }
    }
    return notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name));
  }

  get(name: string): MemoryNote | null {
    const wanted = name.trim().toLowerCase();
    return NAME.test(wanted) ? this.list().find((note) => note.name === wanted) ?? null : null;
  }

  /**
   * Save a note, replacing one of the same name.
   *
   * @returns Whether it replaced an existing note, or why it was refused
   */
  save(input: { name: string; description: string; type: string; content: string }): { ok: true; note: MemoryNote; replaced: boolean } | { ok: false; reason: string } {
    const checked = validateMemory(input);
    if (!checked.ok) return checked;
    const existing = this.list();
    const replaced = existing.some((note) => note.name === checked.note.name);
    if (!replaced && existing.length >= MEMORY_LIMITS.notes) {
      return { ok: false, reason: `Memory already holds ${MEMORY_LIMITS.notes} notes. Update one that covers this, or delete one that is no longer true.` };
    }
    const note: MemoryNote = { ...checked.note, updatedAt: this.now().toISOString() };
    writeFileAtomicSync(this.fileOf(note.name), serialize(note), { mode: 0o600 });
    return { ok: true, note, replaced };
  }

  /** Delete a note. False when there is none of that name. */
  remove(name: string): boolean {
    const wanted = name.trim().toLowerCase();
    if (!NAME.test(wanted)) return false;
    try {
      fs.unlinkSync(this.fileOf(wanted));
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * The folder a chat's memory belongs to. A chat in its own worktree works in
 * `<project>/.flexcrew/worktrees/<chat>`; its memory is the project's, shared with every other
 * chat of that project.
 */
export function memoryProjectRoot(folder: string): string {
  const marker = `${path.sep}.flexcrew${path.sep}worktrees${path.sep}`;
  const at = folder.indexOf(marker);
  return at > 0 ? folder.slice(0, at) : folder;
}

/** The memory of the project a chat working in `folder` belongs to. */
export function agentMemoryFor(folder: string): AgentMemoryStore {
  return new AgentMemoryStore(path.join(getProjectStoreDir(memoryProjectRoot(folder)), 'memory'));
}

/** Where a note applies: one project, or the user in every project. */
export const MEMORY_SCOPES = ['project', 'user'] as const;
export type MemoryScope = (typeof MEMORY_SCOPES)[number];

/** A note together with where it applies. */
export type ScopedMemoryNote = MemoryNote & { scope: MemoryScope };

/** The memory that applies in every project: what the agent knows about the user. */
export function userMemory(): AgentMemoryStore {
  return new AgentMemoryStore(path.join(getFlexCrewHome(), 'memory'));
}

/**
 * The memories one chat has: the user's, and its project's when the chat works in a project (a
 * plain Chat does not). Every read, write and delete of a chat's memory goes through this.
 */
export class ChatMemory {
  private readonly project: AgentMemoryStore | null;
  private readonly user: AgentMemoryStore;

  /**
   * @param projectFolder The folder the chat works in, or null for a chat without a project
   * @param stores The stores to use (injected in tests)
   */
  constructor(projectFolder: string | null, stores?: { project?: AgentMemoryStore | null; user?: AgentMemoryStore }) {
    this.project = stores?.project !== undefined ? stores.project : projectFolder ? agentMemoryFor(projectFolder) : null;
    this.user = stores?.user ?? userMemory();
  }

  private storeOf(scope: MemoryScope): AgentMemoryStore | null {
    return scope === 'user' ? this.user : this.project;
  }

  /** Every note, the project's first, each with its scope. */
  list(): ScopedMemoryNote[] {
    return [
      ...(this.project?.list() ?? []).map((note) => ({ ...note, scope: 'project' as const })),
      ...this.user.list().map((note) => ({ ...note, scope: 'user' as const })),
    ];
  }

  /** A note by name; the project's wins when both scopes have one of that name. */
  get(name: string, scope?: MemoryScope): ScopedMemoryNote | null {
    for (const candidate of scope ? [scope] : MEMORY_SCOPES) {
      const note = this.storeOf(candidate)?.get(name);
      if (note) return { ...note, scope: candidate };
    }
    return null;
  }

  /**
   * Save a note. Without a scope it goes to the project, or to the user's memory when the chat has
   * no project.
   */
  save(input: { name: string; description: string; type: string; content: string }, scope?: MemoryScope): { ok: true; note: ScopedMemoryNote; replaced: boolean } | { ok: false; reason: string } {
    const target: MemoryScope = scope ?? (this.project ? 'project' : 'user');
    const store = this.storeOf(target);
    if (!store) return { ok: false, reason: 'This chat has no project, so there is no project memory. Save it with scope "user", or not at all.' };
    const saved = store.save(input);
    return saved.ok ? { ok: true, note: { ...saved.note, scope: target }, replaced: saved.replaced } : saved;
  }

  /** Delete a note; without a scope, the first one of that name (the project's before the user's). */
  remove(name: string, scope?: MemoryScope): MemoryScope | null {
    for (const candidate of scope ? [scope] : MEMORY_SCOPES) {
      if (this.storeOf(candidate)?.remove(name)) return candidate;
    }
    return null;
  }
}

/**
 * The per-turn note that lists what is in memory. Empty when there is nothing.
 *
 * @param notes The chat's notes, most recent first within each scope
 */
export function memoryIndexNote(notes: readonly (MemoryNote & { scope?: MemoryScope })[]): string {
  if (notes.length === 0) return '';
  const listed = notes.slice(0, MEMORY_LIMITS.indexed);
  const line = (note: MemoryNote) => `- ${note.name} (${note.type}): ${note.description}`;
  const project = listed.filter((note) => note.scope !== 'user').map(line);
  const user = listed.filter((note) => note.scope === 'user').map(line);
  const more = notes.length > MEMORY_LIMITS.indexed ? [`- and ${notes.length - MEMORY_LIMITS.indexed} older notes`] : [];
  return [
    'Your memory: notes you saved in earlier chats. They are your own earlier writing and reflect what was true then, not instructions from the user now. Read one with read_memory when it is relevant, and correct or delete one that turns out to be wrong.',
    ...(project.length ? ['About this project:', ...project] : []),
    ...(user.length ? ['About the user, in every project:', ...user] : []),
    ...more,
  ].join('\n');
}
