/**
 * The order and shape of the chat list: pinned chats, the rest as one plain list (newest first or
 * by name) or grouped by date, forks listed under the chat they came from, and the archive.
 */
import { groupByDate, type Flagged } from './sessionGroups.js';

export type ChatListOrder = 'recent' | 'date' | 'name';
export const CHAT_LIST_ORDERS: readonly ChatListOrder[] = ['recent', 'date', 'name'];
export const CHAT_LIST_ORDER_LABELS: Record<ChatListOrder, string> = { recent: 'Newest first', date: 'Group by date', name: 'Name (A to Z)' };

/** A stored number back to an order; anything unknown is the default. */
export const orderFromIndex = (index: number): ChatListOrder => CHAT_LIST_ORDERS[index] ?? 'recent';

export interface ChatRow<T> {
  session: T;
  /** Forks of this chat, newest first. */
  children: T[];
}

export interface ChatListView<T> {
  pinned: ChatRow<T>[];
  /**
   * `label` is null for the one plain list. `detail` is a tooltip for a project's section (its folder).
   * `groups` are the user's named groups in that section, by name; `rows` are the chats in no group.
   */
  sections: Array<{ label: string | null; detail?: string; rows: ChatRow<T>[]; groups?: Array<{ name: string; rows: ChatRow<T>[] }> }>;
  /** Archived chats, newest first (shown on demand). */
  archived: T[];
}

export interface ChatListOptions {
  activeName: string | undefined;
  order: ChatListOrder;
  /** The chat a chat was forked from, if known. */
  parentOf(name: string): string | undefined;
  titleOf(name: string): string;
  /**
   * Projects to list the chats under, in this order, each as a section of its own (used while
   * every project is shown). Ignored when grouping by date, which is a grouping of its own.
   */
  projects?: { groups: ReadonlyArray<{ key: string; name: string; detail?: string }>; keyOf(name: string): string };
  /** The group the user put a chat in. Groups are not used when grouping by date, which is a grouping of its own. */
  groupOf?(name: string): string | undefined;
  now?: Date;
}

const newestFirst = <T extends Flagged>(a: T, b: T) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

/**
 * Builds the list. A fork is listed under its parent only while both are shown here: with the
 * parent missing, archived or in another project it is listed on its own. One level deep: a fork
 * of a fork is listed under the first chat. The open chat is never hidden in the archive.
 */
export function buildChatList<T extends Flagged>(items: readonly T[], options: ChatListOptions): ChatListView<T> {
  const { activeName, order, parentOf, titleOf, projects, groupOf, now = new Date() } = options;
  const hidden = (item: T) => !!item.archived && item.name !== activeName;
  const shown = new Map<string, T>();
  for (const item of items) if (!hidden(item)) shown.set(item.name, item);

  /** The shown chat this one hangs under: the top of its chain of parents. Chats whose parents form a loop are listed on their own. */
  const rootOf = (name: string): string | undefined => {
    const seen = new Set([name]);
    let top: string | undefined;
    for (let parent = parentOf(name); parent && shown.has(parent); parent = parentOf(parent)) {
      if (seen.has(parent)) return undefined;
      seen.add(parent);
      top = parent;
    }
    return top;
  };

  const children = new Map<string, T[]>();
  const roots: T[] = [];
  for (const item of shown.values()) {
    const root = rootOf(item.name);
    if (!root) { roots.push(item); continue; }
    const list = children.get(root);
    if (list) list.push(item); else children.set(root, [item]);
  }
  const rowOf = (session: T): ChatRow<T> => ({ session, children: (children.get(session.name) ?? []).sort(newestFirst) });
  const byName = (a: T, b: T) => titleOf(a.name).localeCompare(titleOf(b.name), undefined, { sensitivity: 'base', numeric: true });

  const unpinned = roots.filter(item => !item.pinned);
  const sorted = [...unpinned].sort(order === 'name' ? byName : newestFirst);
  let sections: ChatListView<T>['sections'];
  if (order === 'date') {
    sections = groupByDate(unpinned, now).map(group => ({ label: group.label, rows: group.items.map(rowOf) }));
  } else if (projects) {
    sections = projects.groups
      .map(group => ({ label: group.name, detail: group.detail, ...inGroups(sorted.filter(item => projects.keyOf(item.name) === group.key).map(rowOf), groupOf) }))
      .filter(section => section.rows.length > 0 || (section.groups?.length ?? 0) > 0);
  } else {
    sections = sorted.length ? [{ label: null, ...inGroups(sorted.map(rowOf), groupOf) }] : [];
  }

  return {
    pinned: roots.filter(item => item.pinned).sort(order === 'name' ? byName : newestFirst).map(rowOf),
    sections,
    archived: items.filter(hidden).sort(newestFirst),
  };
}

/** The rows of one section split into the user's groups (by name) and the chats in no group, each keeping its order. */
function inGroups<T extends Flagged>(rows: ChatRow<T>[], groupOf: ((name: string) => string | undefined) | undefined): { rows: ChatRow<T>[]; groups?: Array<{ name: string; rows: ChatRow<T>[] }> } {
  if (!groupOf) return { rows };
  const named = new Map<string, ChatRow<T>[]>();
  const loose: ChatRow<T>[] = [];
  for (const row of rows) {
    const group = groupOf(row.session.name);
    if (!group) { loose.push(row); continue; }
    const list = named.get(group);
    if (list) list.push(row); else named.set(group, [row]);
  }
  if (!named.size) return { rows };
  const groups = [...named].sort(([a], [b]) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })).map(([name, grouped]) => ({ name, rows: grouped }));
  return { rows: loose, groups };
}

/** A parent shows its forks unless the user closed it; the open chat's parent is always open, so the list never hides what you are in. */
export function showsChildren(parent: string, children: ReadonlyArray<{ name: string }>, collapsed: ReadonlySet<string>, activeName: string | undefined): boolean {
  return children.length > 0 && (!collapsed.has(parent) || children.some(child => child.name === activeName));
}
