import { useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import type { ContextMenuItem } from '@flexcrew/ui';
import type { Chat } from '../lib/types.js';
import type { ChatListApi } from './useChatList.js';

/** Row menu, inline rename and delete confirmation for the chat list. */
export function useSidebar(list: ChatListApi, onDeleted: (chatId: string) => void) {
  const [menu, setMenu] = useState<{ chat: Chat; x: number; y: number } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [deleting, setDeleting] = useState<Chat | null>(null);

  const startEdit = (chat: Chat) => { setEditingId(chat.id); setDraft(chat.title); setMenu(null); };
  const commitEdit = async () => {
    const id = editingId;
    const title = draft.trim();
    setEditingId(null);
    const chat = list.chats.find((candidate) => candidate.id === id);
    if (id && title && chat && title !== chat.title) await list.patch(id, { title });
  };

  const menuItems = useMemo<ContextMenuItem[]>(() => {
    if (!menu) return [];
    const { chat } = menu;
    return [
      { id: 'rename', label: 'Rename', icon: Pencil, onSelect: () => startEdit(chat) },
      { id: 'pin', label: chat.pinned ? 'Unpin' : 'Pin', icon: chat.pinned ? PinOff : Pin, onSelect: () => { setMenu(null); void list.patch(chat.id, { pinned: !chat.pinned }); } },
      { id: 'archive', label: chat.archived ? 'Restore' : 'Archive', icon: chat.archived ? ArchiveRestore : Archive, onSelect: () => { setMenu(null); void list.patch(chat.id, { archived: !chat.archived }); } },
      { id: 'delete', label: 'Delete…', icon: Trash2, danger: true, separatorBefore: true, onSelect: () => { setMenu(null); setDeleting(chat); } },
    ];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu, list]);

  const confirmDelete = async () => {
    if (!deleting) return;
    const id = deleting.id;
    setDeleting(null);
    await list.remove(id);
    onDeleted(id);
  };

  return {
    menu, menuItems, openMenu: (chat: Chat, x: number, y: number) => setMenu({ chat, x, y }), closeMenu: () => setMenu(null),
    editingId, draft, setDraft, startEdit, commitEdit, cancelEdit: () => setEditingId(null),
    deleting, requestDelete: setDeleting, confirmDelete, cancelDelete: () => setDeleting(null),
  };
}
