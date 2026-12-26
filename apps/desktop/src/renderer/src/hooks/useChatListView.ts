import { useCallback, useMemo, useState } from 'react';
import { CHAT_LIST_ORDERS, CHAT_LIST_ORDER_LABELS, buildChatList, showsChildren, type ChatListOptions, type ChatListOrder } from '../lib/chatList.js';
import { readChatListOrder, writeChatListOrder } from '../lib/chatListPrefs.js';
import type { Flagged } from '../lib/sessionGroups.js';
import type { ProjectMenuItem } from './useChatProjects.js';

interface Options<T> {
  /** The chats to lay out (already narrowed to a project, if one is chosen). */
  sessions: readonly T[];
  activeSession: string;
  parentOf: ChatListOptions['parentOf'];
  groupOf?: ChatListOptions['groupOf'];
  titleOf: ChatListOptions['titleOf'];
  /** Set while every project is shown: the chats are listed under their projects. */
  projects: ChatListOptions['projects'];
}

/**
 * How the chat list is laid out: its order (remembered), which forks are folded away, whether the
 * archive is open, and the menu that changes those.
 */
export function useChatListView<T extends Flagged>({ sessions, activeSession, parentOf, groupOf, titleOf, projects }: Options<T>) {
  const [order, setOrderState] = useState<ChatListOrder>(readChatListOrder);
  const setOrder = useCallback((next: ChatListOrder) => { setOrderState(next); writeChatListOrder(next); }, []);
  const [showArchived, setShowArchived] = useState(false);
  const toggleArchived = useCallback(() => setShowArchived(value => !value), []);

  const list = useMemo(
    () => buildChatList(sessions, { activeName: activeSession, order, parentOf, groupOf, titleOf, projects }),
    [sessions, activeSession, order, parentOf, groupOf, titleOf, projects],
  );

  /** Parents whose forks the user folded away (for as long as the app is open). */
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const forksShown = useCallback(
    (parent: string, children: ReadonlyArray<{ name: string }>) => showsChildren(parent, children, collapsed, activeSession),
    [collapsed, activeSession],
  );
  const toggleForks = useCallback((parent: string) => setCollapsed(current => {
    const next = new Set(current);
    if (!next.delete(parent)) next.add(parent);
    return next;
  }), []);

  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const openMenu = useCallback((x: number, y: number) => setMenu({ x, y }), []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const menuItems = useMemo((): ProjectMenuItem[] => [
    ...CHAT_LIST_ORDERS.map(id => ({ id, label: CHAT_LIST_ORDER_LABELS[id], checked: order === id, run: () => setOrder(id) })),
    { id: 'archived', label: 'Show archived chats', checked: showArchived, separatorBefore: true, run: toggleArchived },
  ], [order, setOrder, showArchived, toggleArchived]);

  return { list, forksShown, toggleForks, showArchived, toggleArchived, menu, openMenu, closeMenu, menuItems };
}
