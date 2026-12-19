/**
 * A small memory of the user's recent Flex Pilot tasks and the preferences they stated in them
 * ("remember that I use Arc", "I prefer dark mode"), so a later task can build on them. Pure and
 * free of Node imports; the host keeps it in a private file and the window shows it in Settings.
 *
 * Rules:
 * - Only a task the user started themselves is remembered (the host decides that); a task a live
 *   call's model asked for never becomes a memory, so a model cannot plant a preference.
 * - Every entry is one plain line, bounded, and never kept when it looks like or mentions a
 *   password, key or token: memory is sent to the model with every task.
 * - What the planner is told is bounded too, newest first, and framed as the user's earlier words.
 */

import { looksLikeSecret } from '../../../utils/text/looksLikeSecret.js';
import { plainLine } from '../../../utils/text/plainLine.js';

export const MEMORY_LIMITS = {
  tasks: 12,
  preferences: 12,
  entryChars: 200,
  /** Most characters of memory one task is told. */
  contextChars: 1500,
} as const;

export type PilotMemoryKind = 'tasks' | 'preferences';

export interface PilotMemoryEntry {
  text: string;
  /** When it was remembered, in ms since the epoch. */
  at: number;
}

export interface PilotMemory {
  tasks: PilotMemoryEntry[];
  preferences: PilotMemoryEntry[];
}

export const EMPTY_PILOT_MEMORY: PilotMemory = { tasks: [], preferences: [] };

/** What one task is told: stated preferences and recent tasks, newest first. */
export interface PilotMemoryContext {
  preferences: string[];
  recentTasks: string[];
}

/** Words that mark text as being about a credential: such text is never kept at all. */
const CREDENTIAL_WORDS = /\b(?:password|passcode|passphrase|pin code|api[ _-]?key|secret|token|2fa|one[- ]time code)s?\b/i;

/** A word that looks like a key or token: long, only key characters, letters and digits mixed. */
function looksLikeKeyWord(word: string): boolean {
  const core = word.replace(/^[^\w]+|[^\w]+$/g, '');
  return core.length >= 20 && /^[A-Za-z0-9\-_./+=]+$/.test(core) && /\d/.test(core) && /[A-Za-z]/.test(core);
}

/**
 * The text as a memory entry: one plain line without key-like words, cut to the entry limit;
 * null when nothing is left or the text is about a credential.
 */
export function memoryEntryText(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  if (CREDENTIAL_WORDS.test(text) || looksLikeSecret(text)) return null;
  const words = plainLine(text, 4000).split(' ').filter((w) => w && !looksLikeKeyWord(w));
  const line = plainLine(words.join(' '), MEMORY_LIMITS.entryChars);
  return line || null;
}

const REMEMBER_PREFIXES = ['remember that ', 'remember: ', 'remember '];
const PREFERENCE_PREFIXES = ['i prefer ', 'i always ', 'i never ', 'i like ', 'i use ', 'call me ', 'always ', 'never ', 'my name is '];

/** The preference a task states ("remember that I use Arc" → "I use Arc"), or null. */
export function statedPreference(task: string): string | null {
  const text = task.trim();
  const lower = text.toLowerCase();
  for (const prefix of REMEMBER_PREFIXES) {
    if (lower.startsWith(prefix)) return text.slice(prefix.length).trim() || null;
  }
  return PREFERENCE_PREFIXES.some((prefix) => lower.startsWith(prefix)) ? text : null;
}

/** `list` with `text` at the front, a same-text entry (ignoring case) replaced, cut to `max`. */
function withEntry(list: readonly PilotMemoryEntry[], text: string, at: number, max: number): PilotMemoryEntry[] {
  const key = text.toLowerCase();
  return [{ text, at }, ...list.filter((e) => e.text.toLowerCase() !== key)].slice(0, max);
}

/** The memory after the user started `task`: the task itself, and the preference it states, if any. */
export function rememberTask(memory: PilotMemory, task: string, now: number): PilotMemory {
  const text = memoryEntryText(task);
  if (!text) return memory;
  const stated = statedPreference(task);
  const preference = stated ? memoryEntryText(stated) : null;
  return {
    tasks: withEntry(memory.tasks, text, now, MEMORY_LIMITS.tasks),
    preferences: preference ? withEntry(memory.preferences, preference, now, MEMORY_LIMITS.preferences) : memory.preferences,
  };
}

export type MemoryChange = { ok: true; memory: PilotMemory } | { ok: false; reason: string };

/** The memory without one entry the user removed in Settings. */
export function forgetEntry(memory: PilotMemory, kind: unknown, index: unknown): MemoryChange {
  if ((kind !== 'tasks' && kind !== 'preferences') || !Number.isSafeInteger(index)) return { ok: false, reason: 'invalid entry' };
  const list = memory[kind];
  if ((index as number) < 0 || (index as number) >= list.length) return { ok: false, reason: 'that entry is gone' };
  return { ok: true, memory: { ...memory, [kind]: list.filter((_, i) => i !== index) } };
}

/** What one task is told, bounded to `contextChars` in all; preferences come first. */
export function memoryContext(memory: PilotMemory): PilotMemoryContext {
  let left: number = MEMORY_LIMITS.contextChars;
  const take = (entries: readonly PilotMemoryEntry[]): string[] => {
    const out: string[] = [];
    for (const { text } of entries) {
      if (text.length > left) break;
      out.push(text);
      left -= text.length;
    }
    return out;
  };
  const preferences = take(memory.preferences);
  return { preferences, recentTasks: take(memory.tasks) };
}

/** Memory read back from disk: anything that would not pass the rules above is dropped. */
export function parsePilotMemory(raw: unknown): PilotMemory {
  if (typeof raw !== 'object' || raw === null) return EMPTY_PILOT_MEMORY;
  const r = raw as Record<string, unknown>;
  const read = (value: unknown, max: number): PilotMemoryEntry[] => {
    const out: PilotMemoryEntry[] = [];
    for (const item of Array.isArray(value) ? value : []) {
      if (out.length >= max || typeof item !== 'object' || item === null) continue;
      const { text, at } = item as Record<string, unknown>;
      const clean = memoryEntryText(text);
      if (!clean || typeof at !== 'number' || !Number.isFinite(at) || at < 0) continue;
      if (out.some((e) => e.text.toLowerCase() === clean.toLowerCase())) continue;
      out.push({ text: clean, at });
    }
    return out;
  };
  return { tasks: read(r.tasks, MEMORY_LIMITS.tasks), preferences: read(r.preferences, MEMORY_LIMITS.preferences) };
}

/** Whether there is anything to show or clear. */
export function memoryIsEmpty(memory: PilotMemory): boolean {
  return memory.tasks.length === 0 && memory.preferences.length === 0;
}
