import { sessionModeForName, type SessionTab } from '@flexcrew/core/utils/sessionNames.js';

export type HistoryStatus = 'all' | 'active' | 'pinned' | 'archived';
export type HistoryMode = 'all' | SessionTab;

export const MODE_LABELS: Record<SessionTab, string> = {
  chat: 'Chat', cowork: 'Cowork', code: 'Code', design: 'Design', diagram: 'Diagram', datahub: 'DataHub', finance: 'Finance', server: 'Server',
};

export interface HistorySession {
  name: string;
  updatedAt: string;
  pinned?: boolean;
  archived?: boolean;
}

export interface HistoryFilter {
  status: HistoryStatus;
  mode: HistoryMode;
  query: string;
}

/** Which mode's list a chat belongs to (the agent's "build" mode is shown as Code). */
export function sessionTabFor(name: string): SessionTab {
  const mode = sessionModeForName(name);
  return mode === 'build' ? 'code' : (mode as SessionTab);
}

const byNewest = (a: HistorySession, b: HistorySession) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

/**
 * Chats matching the status, mode and text filters, newest first. A text query matches the displayed
 * title or any name in `contentMatches` (chats whose messages matched a content search).
 */
export function filterHistory<T extends HistorySession>(
  items: T[],
  filter: HistoryFilter,
  titleOf: (item: T) => string,
  contentMatches: ReadonlySet<string> = new Set(),
): T[] {
  const q = filter.query.trim().toLowerCase();
  return items
    .filter(item => {
      if (filter.status === 'active' && item.archived) return false;
      if (filter.status === 'pinned' && !(item.pinned && !item.archived)) return false;
      if (filter.status === 'archived' && !item.archived) return false;
      if (filter.mode !== 'all' && sessionTabFor(item.name) !== filter.mode) return false;
      if (q && !titleOf(item).toLowerCase().includes(q) && !contentMatches.has(item.name)) return false;
      return true;
    })
    .sort(byNewest);
}

export interface HistoryCounts { total: number; active: number; pinned: number; archived: number }

export function historyCounts(items: HistorySession[]): HistoryCounts {
  return {
    total: items.length,
    active: items.filter(i => !i.archived).length,
    pinned: items.filter(i => i.pinned && !i.archived).length,
    archived: items.filter(i => i.archived).length,
  };
}

/** "Archive all": everything shown that isn't archived, pinned or the chat you have open. */
export function archiveAllTargets(items: HistorySession[], activeName: string | undefined): string[] {
  return items.filter(i => !i.archived && !i.pinned && i.name !== activeName).map(i => i.name);
}

/** "Restore all": every archived chat shown. */
export function restoreAllTargets(items: HistorySession[]): string[] {
  return items.filter(i => i.archived).map(i => i.name);
}

export type SelectionAction = 'archive' | 'restore' | 'delete';

/** Applies a bulk action to the selected chats, skipping ones it would not change. */
export function selectionTargets(action: SelectionAction, items: HistorySession[], selected: ReadonlySet<string>): string[] {
  return items
    .filter(i => selected.has(i.name))
    .filter(i => (action === 'archive' ? !i.archived : action === 'restore' ? !!i.archived : true))
    .map(i => i.name);
}

/** "1 chat" / "3 chats". */
export function pluralChats(count: number): string {
  return `${count} chat${count === 1 ? '' : 's'}`;
}

export type ConfirmKind = 'archive-all' | 'restore-all' | 'delete';

export interface ConfirmCopy {
  title: string;
  description: string;
  confirmLabel: string;
  destructive: boolean;
}

/**
 * Wording for the bulk-action confirmation. `titles` are the (first few) chat titles, used to name
 * what will be deleted; `count` is the full number affected.
 */
export function confirmCopy(kind: ConfirmKind, count: number, titles: string[] = []): ConfirmCopy {
  if (kind === 'delete') {
    const named = titles.map(t => `“${t}”`).join(', ');
    const more = count > titles.length ? ` and ${count - titles.length} more` : '';
    return {
      title: `Delete ${pluralChats(count)}?`,
      description: `${named}${more} will be permanently deleted with their entire history. This can’t be undone. Project files are kept.`,
      confirmLabel: 'Delete',
      destructive: true,
    };
  }
  if (kind === 'restore-all') {
    return { title: `Restore ${pluralChats(count)}?`, description: 'They will return to your chat lists in their modes.', confirmLabel: 'Restore all', destructive: false };
  }
  return {
    title: `Archive ${pluralChats(count)}?`,
    description: 'They will be hidden from the sidebar but not deleted, and stay searchable. Pinned chats and the chat you have open are skipped. You can restore them any time.',
    confirmLabel: 'Archive all',
    destructive: false,
  };
}
