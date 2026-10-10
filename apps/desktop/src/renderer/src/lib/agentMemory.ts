/**
 * What the "Agent memory" dialog shows: the notes the agent keeps for a project, grouped by kind.
 * Pure: the component only draws this.
 */
import type { MemoryNote, MemoryType } from '@flexcrew/core/services/memory/agentMemory.js';

export interface MemoryRow {
  name: string;
  description: string;
  content: string;
  /** When it was last written, for display; empty when unknown. */
  written: string;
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

function writtenOn(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * The notes grouped by kind, in a fixed order; kinds without notes are left out.
 *
 * @param notes The project's notes, most recent first
 * @param expanded The name of the note whose text is shown, if any
 */
export function memoryGroups(notes: readonly MemoryNote[], expanded: string | null = null): MemoryGroup[] {
  return GROUPS
    .map(group => ({
      ...group,
      rows: notes.filter(note => note.type === group.type).map(note => ({ name: note.name, description: note.description, content: note.content, written: writtenOn(note.updatedAt), open: note.name === expanded })),
    }))
    .filter(group => group.rows.length > 0);
}

/** The line under the dialog's title. */
export function memorySummary(count: number): string {
  if (count === 0) return 'Nothing saved for this project yet.';
  return `${count} ${count === 1 ? 'note' : 'notes'} the agent saved for this project. They are kept on this computer, outside the project folder.`;
}
