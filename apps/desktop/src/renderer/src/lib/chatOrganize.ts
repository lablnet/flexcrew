/**
 * Organising the chat list by hand: the row-menu entries, the groups a chat can join and the chats
 * it can be nested under. Pure; the host checks the same rules again (core `chatGroups.ts`,
 * `chatPlacesHost.nestUnder`).
 */
import { nestWouldLoop } from '@flexcrew/core/services/sessions/chatGroups.js';
import { sessionModeForName } from '@flexcrew/core/utils/sessionNames.js';

export type OrganizeKind = 'group' | 'nest';

export interface OrganizeEntry {
  id: 'move-to-group' | 'leave-group' | 'nest-under' | 'unnest';
  label: string;
  /** Opens the dialog of that kind, or (null) acts at once. */
  opens: OrganizeKind | null;
}

/** Row-menu entries for one chat, given where it is now. */
export function organizeEntries(place: { group?: string; parent?: string } | undefined, parentTitle: string | undefined): OrganizeEntry[] {
  return [
    { id: 'move-to-group', label: place?.group ? 'Move to another group…' : 'Move to group…', opens: 'group' },
    ...(place?.group ? [{ id: 'leave-group' as const, label: `Remove from "${place.group}"`, opens: null }] : []),
    { id: 'nest-under', label: place?.parent ? 'Nest under another chat…' : 'Nest under a chat…', opens: 'nest' },
    ...(place?.parent ? [{ id: 'unnest' as const, label: parentTitle ? `Show on its own (not under "${parentTitle}")` : 'Show on its own', opens: null }] : []),
  ];
}

interface Candidate { name: string; archived?: boolean }

/** The group names already used by chats of the same project, sorted, for the group dialog. */
export function groupsInProject(chats: readonly Candidate[], groupOf: (name: string) => string | undefined, sameProject: (name: string) => boolean): string[] {
  const names = new Set<string>();
  for (const chat of chats) {
    const group = groupOf(chat.name);
    if (group && sameProject(chat.name)) names.add(group);
  }
  return [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
}

/**
 * Chats `child` may be nested under: shown (not archived), the same kind and project, not `child`
 * itself and not one of the chats under it (which would close a loop).
 */
export function nestCandidates(
  child: string,
  chats: readonly Candidate[],
  parentOf: (name: string) => string | undefined,
  sameProject: (name: string) => boolean,
): string[] {
  const kind = sessionModeForName(child);
  return chats
    .filter(chat => !chat.archived && chat.name !== child && sessionModeForName(chat.name) === kind && sameProject(chat.name))
    .filter(chat => !nestWouldLoop(child, chat.name, parentOf))
    .map(chat => chat.name);
}

/** The words of the organise dialog for one chat. */
export function organizeDialogCopy(kind: OrganizeKind, chatTitle: string) {
  return kind === 'group'
    ? {
      title: 'Move to group',
      description: `Put "${chatTitle}" in a group of this project. Type a new name or pick one below. Leave it empty for no group.`,
      action: 'Move',
      listLabel: 'Groups in this project',
      empty: null,
    }
    : {
      title: 'Nest under a chat',
      description: `List "${chatTitle}" under another chat of the same kind in this project.`,
      action: 'Nest',
      listLabel: 'Chats to nest under',
      empty: 'There is no other chat of this kind in this project to nest it under.',
    };
}
