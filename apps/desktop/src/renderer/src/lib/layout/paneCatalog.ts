import type { PaneId } from './paneLayout.js';

/** One thing the right-hand panel can show, as the "+" menu and the empty panel list it. */
export interface PaneEntry {
  id: PaneId;
  label: string;
  /** One line saying what it is, for someone who has not used it. */
  description: string;
  group: PaneGroupId;
}

export type PaneGroupId = 'workspace' | 'tools' | 'assist';

export const PANE_GROUP_LABELS: Record<PaneGroupId, string> = { workspace: 'Your work', tools: 'Tools', assist: 'Assistants' };

const ENTRIES: readonly PaneEntry[] = [
  { id: 'explorer', label: 'Files', description: 'Browse the project and open a file in the editor', group: 'workspace' },
  { id: 'plan', label: 'Plan', description: "The agent's steps for this task", group: 'workspace' },
  { id: 'context', label: 'Context', description: 'Files the agent read or edited in this chat', group: 'workspace' },
  { id: 'tasks', label: 'Background tasks', description: 'Commands and servers the agent left running', group: 'workspace' },
  { id: 'deliverables', label: 'Deliverables', description: 'Finished files the agent saved for you', group: 'workspace' },
  { id: 'schedule', label: 'Schedule', description: 'Tasks that run on their own', group: 'workspace' },
  { id: 'changes', label: 'Changes', description: 'What this chat changed, with room to comment', group: 'tools' },
  { id: 'browser', label: 'Browser', description: 'The page the agent is looking at', group: 'tools' },
  { id: 'terminal', label: 'Terminal', description: 'Run commands in the project', group: 'tools' },
  { id: 'tests', label: 'Tests', description: 'Run the tests and see what failed', group: 'tools' },
  { id: 'timeline', label: 'Timeline', description: 'Go back to an earlier turn or fork from it', group: 'tools' },
  { id: 'sidechat', label: 'Side chat', description: 'Ask a question without touching this conversation', group: 'assist' },
  { id: 'project', label: 'Project index', description: 'The code map the agent searches, and what is in it', group: 'assist' },
  { id: 'subagent', label: 'Specialists', description: 'Helpers the agent started for parts of the work', group: 'assist' },
  { id: 'chat', label: 'Another chat', description: 'Keep a second chat open beside this one', group: 'assist' },
];

/** Only in a Code chat; Cowork chats have no Git project. */
const CODE_ONLY: readonly PaneId[] = ['timeline', 'tests', 'project'];
/** Only in a Cowork chat. */
const COWORK_ONLY: readonly PaneId[] = ['schedule', 'deliverables'];

/** Whether a pane belongs in this kind of chat. The dock and the menu agree through this. */
export function paneAllowed(pane: PaneId, kind: 'code' | 'cowork'): boolean {
  return kind === 'code' ? !COWORK_ONLY.includes(pane) : !CODE_ONLY.includes(pane);
}

/** What can be opened in this kind of chat, in menu order. */
export function launchablePanes(kind: 'code' | 'cowork'): PaneEntry[] {
  return ENTRIES.filter(entry => paneAllowed(entry.id, kind));
}

/** The entries grouped for display, leaving out a group with nothing in it. */
export function launcherGroups(entries: readonly PaneEntry[]): Array<{ id: PaneGroupId; label: string; entries: PaneEntry[] }> {
  return (Object.keys(PANE_GROUP_LABELS) as PaneGroupId[])
    .map(id => ({ id, label: PANE_GROUP_LABELS[id], entries: entries.filter(entry => entry.group === id) }))
    .filter(group => group.entries.length > 0);
}
