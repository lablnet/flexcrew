/**
 * What the "Agent memory" dialog shows: the notes the agent keeps, grouped by kind, and the draft
 * of the note the user is correcting. Pure: the component only draws this.
 */
import type { MemoryScope, MemoryType, ScopedMemoryNote } from '@flexcrew/core/services/memory/agentMemory.js';

export interface MemoryRow {
  /** Unique in the list: a project note and a user note may share a name. */
  key: string;
  name: string;
  scope: MemoryScope;
  type: MemoryType;
  description: string;
  content: string;
  /** When it was last written, for display; empty when unknown. */
  written: string;
  /** Shown for a note that applies in every project; empty for one of this project. */
  scopeLabel: string;
  /** Its text is shown (the user opened it). */
  open: boolean;
}

export interface MemoryGroup {
  type: MemoryType;
  title: string;
  /** What this kind of note is, in a few words. */
  hint: string;
  rows: MemoryRow[];
}

const GROUPS: ReadonlyArray<Pick<MemoryGroup, 'type' | 'title' | 'hint'>> = [
  { type: 'feedback', title: 'How you want it to work', hint: 'Corrections and confirmed ways of working.' },
  { type: 'user', title: 'About you', hint: 'Your role and preferences.' },
  { type: 'project', title: 'About this project', hint: 'Goals, constraints and decisions the code does not show.' },
  { type: 'reference', title: 'Where things are', hint: 'Dashboards, tickets and documents outside the project.' },
];

/** The key of a note in the list. */
export function memoryKey(note: Pick<ScopedMemoryNote, 'scope' | 'name'>): string {
  return `${note.scope}:${note.name}`;
}

function writtenOn(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * The notes grouped by kind, in a fixed order; kinds without notes are left out.
 *
 * @param notes The chat's notes
 * @param expanded The key of the note whose text is shown, if any
 */
export function memoryGroups(notes: readonly ScopedMemoryNote[], expanded: string | null = null): MemoryGroup[] {
  return GROUPS
    .map(group => ({
      ...group,
      rows: notes.filter(note => note.type === group.type).map(note => ({
        key: memoryKey(note), name: note.name, scope: note.scope, type: note.type, description: note.description, content: note.content,
        written: writtenOn(note.updatedAt), scopeLabel: note.scope === 'user' ? 'All projects' : '', open: memoryKey(note) === expanded,
      })),
    }))
    .filter(group => group.rows.length > 0);
}

/** The line under the dialog's title. */
export function memorySummary(notes: readonly Pick<ScopedMemoryNote, 'scope'>[]): string {
  if (notes.length === 0) return 'Nothing saved yet.';
  const everywhere = notes.filter(note => note.scope === 'user').length;
  const here = notes.length - everywhere;
  const parts = [here > 0 ? `${here} for this project` : '', everywhere > 0 ? `${everywhere} for all your projects` : ''].filter(Boolean);
  return `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} the agent saved (${parts.join(', ')}). They are kept on this computer, outside the project folder.`;
}

/** The text fields of a note while the user corrects it. */
export interface MemoryDraft {
  key: string;
  description: string;
  content: string;
}

export function draftOf(row: Pick<MemoryRow, 'key' | 'description' | 'content'>): MemoryDraft {
  return { key: row.key, description: row.description, content: row.content };
}

/** Whether a draft can be saved: both fields filled in, and something changed. */
export function canSaveDraft(draft: MemoryDraft, row: Pick<MemoryRow, 'description' | 'content'>): boolean {
  const description = draft.description.trim();
  const content = draft.content.trim();
  return description.length > 0 && content.length > 0 && (description !== row.description || content !== row.content);
}
