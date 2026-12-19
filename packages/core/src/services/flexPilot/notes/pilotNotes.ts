/**
 * What the user tells Flex Pilot once instead of in every task: standing instructions ("always
 * use my work account") and notes for one app ("in Mail, the archive button is on the right").
 * Pure and free of Node imports; the window uses the same checks before asking. Kept text is
 * bounded, never looks like a secret (it is sent to a model again and again), and an app's notes
 * reach only a run aimed at that app.
 */

import { looksLikeSecret } from '../../../utils/text/looksLikeSecret.js';
import type { PilotMemoryContext } from '../memory/pilotMemory.js';

export const NOTE_LIMITS = {
  instructionChars: 2000,
  instructionLines: 20,
  apps: 50,
  appChars: 200,
  notesPerApp: 20,
  noteChars: 300,
} as const;

export interface PilotAppNotes {
  app: string;
  notes: string[];
}

export interface PilotNotes {
  instructions: string;
  apps: PilotAppNotes[];
}

export const EMPTY_PILOT_NOTES: PilotNotes = { instructions: '', apps: [] };

/** What one run is told: the instructions as lines, and the notes of its app if it has any. */
export interface PilotGuidance {
  instructions?: readonly string[];
  appNotes?: { app: string; lines: readonly string[] };
  /** The user's stated preferences and recent tasks, when memory is on. */
  memory?: PilotMemoryContext;
}

export type NotesChange = { ok: true; notes: PilotNotes } | { ok: false; reason: string };

/** Apps are matched by name, ignoring case and spacing ("Notes" and " notes "). */
export function sameApp(a: string, b: string): boolean {
  return key(a) === key(b);
}

function key(app: string): string {
  return app.trim().replace(/\s+/g, ' ').toLowerCase();
}

const SECRET = 'that looks like a password or key; Flex Pilot does not keep those';

export function setInstructions(notes: PilotNotes, text: unknown): NotesChange {
  if (typeof text !== 'string') return { ok: false, reason: 'invalid instructions' };
  const value = text.trim();
  if (value.length > NOTE_LIMITS.instructionChars) return { ok: false, reason: `keep the instructions under ${NOTE_LIMITS.instructionChars} characters` };
  if (value.split('\n').filter((l) => l.trim()).length > NOTE_LIMITS.instructionLines) return { ok: false, reason: `keep the instructions to ${NOTE_LIMITS.instructionLines} lines` };
  if (looksLikeSecret(value)) return { ok: false, reason: SECRET };
  return { ok: true, notes: { ...notes, instructions: value } };
}

export function addAppNote(notes: PilotNotes, app: unknown, text: unknown): NotesChange {
  if (typeof app !== 'string' || !app.trim() || app.length > NOTE_LIMITS.appChars) return { ok: false, reason: 'name the app the note is for' };
  if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'write the note' };
  const note = text.trim().replace(/\s+/g, ' ');
  if (note.length > NOTE_LIMITS.noteChars) return { ok: false, reason: `keep a note under ${NOTE_LIMITS.noteChars} characters` };
  if (looksLikeSecret(note)) return { ok: false, reason: SECRET };
  const existing = notes.apps.find((a) => sameApp(a.app, app));
  if (existing && existing.notes.length >= NOTE_LIMITS.notesPerApp) return { ok: false, reason: `${existing.app} already has ${NOTE_LIMITS.notesPerApp} notes; remove one first` };
  if (!existing && notes.apps.length >= NOTE_LIMITS.apps) return { ok: false, reason: `notes are kept for at most ${NOTE_LIMITS.apps} apps` };
  const apps = existing
    ? notes.apps.map((a) => (a === existing ? { ...a, notes: [...a.notes, note] } : a))
    : [...notes.apps, { app: app.trim().replace(/\s+/g, ' '), notes: [note] }];
  return { ok: true, notes: { ...notes, apps } };
}

export function removeAppNote(notes: PilotNotes, app: unknown, index: unknown): NotesChange {
  if (typeof app !== 'string' || !Number.isSafeInteger(index)) return { ok: false, reason: 'invalid note' };
  const existing = notes.apps.find((a) => sameApp(a.app, app));
  if (!existing || (index as number) < 0 || (index as number) >= existing.notes.length) return { ok: false, reason: 'that note is gone' };
  const left = existing.notes.filter((_, i) => i !== index);
  const apps = left.length ? notes.apps.map((a) => (a === existing ? { ...a, notes: left } : a)) : notes.apps.filter((a) => a !== existing);
  return { ok: true, notes: { ...notes, apps } };
}

/** What a run aimed at `app` (or the whole screen) is told. */
export function guidanceFor(notes: PilotNotes, app: string | null): PilotGuidance {
  const instructions = notes.instructions.split('\n').map((l) => l.trim()).filter(Boolean);
  const own = app ? notes.apps.find((a) => sameApp(a.app, app)) : undefined;
  return {
    ...(instructions.length ? { instructions } : {}),
    ...(own?.notes.length ? { appNotes: { app: own.app, lines: own.notes } } : {}),
  };
}

/** What a reset clears, for the user to see. */
export function resetSummary(notes: PilotNotes): string {
  const count = notes.apps.reduce((sum, a) => sum + a.notes.length, 0);
  const parts = [notes.instructions ? 'your instructions' : '', count ? `${count} app ${count === 1 ? 'note' : 'notes'}` : ''].filter(Boolean);
  return parts.length ? `Cleared ${parts.join(' and ')}.` : 'There was nothing to clear.';
}

/** Notes read back from disk: anything that would not pass the checks above is dropped. */
export function parsePilotNotes(raw: unknown): PilotNotes {
  if (typeof raw !== 'object' || raw === null) return EMPTY_PILOT_NOTES;
  const r = raw as Record<string, unknown>;
  let notes = EMPTY_PILOT_NOTES;
  const set = setInstructions(notes, typeof r.instructions === 'string' ? r.instructions : '');
  if (set.ok) notes = set.notes;
  for (const entry of Array.isArray(r.apps) ? r.apps : []) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { app, notes: list } = entry as Record<string, unknown>;
    for (const text of Array.isArray(list) ? list : []) {
      const added = addAppNote(notes, app, text);
      if (added.ok) notes = added.notes;
    }
  }
  return notes;
}
