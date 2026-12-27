import { useCallback, useMemo, useState } from 'react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import { parseChatGroup } from '@flexcrew/core/services/sessions/chatGroups.js';
import type { ChatPlaceInfo, ChatPlaces } from '../../../shared/chatPlaces.js';
import { groupsInProject, nestCandidates, organizeEntries, type OrganizeKind } from '../lib/chatOrganize.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

interface Options {
  /** The chats of this list. */
  sessions: SessionMeta[];
  display(name: string): string;
  placeOf(name: string): ChatPlaceInfo | undefined;
  parentOf(name: string): string | undefined;
  groupOf(name: string): string | undefined;
  sameProject(a: string, b: string): boolean;
  /** The host's places after a change, so the list redraws at once. */
  applyPlaces(next: ChatPlaces): void;
  /** Shows an error from an action that runs straight from the menu. */
  reportError(message: string): void;
}

export interface OrganizeMenuItem {
  id: 'move-to-group' | 'leave-group' | 'nest-under' | 'unnest';
  label: string;
  run: () => void;
}

export interface OrganizeDialog {
  kind: OrganizeKind;
  chat: string;
  chatTitle: string;
  /** Group dialog: the groups already used in this project. Nest dialog: the chats it can go under. */
  choices: Array<{ value: string; label: string }>;
  /** The chat's group or parent now. */
  current?: string;
}

/** Grouping chats and nesting them by hand, from the row menu: the entries, the dialog and the calls to the host. */
export function useChatOrganize({ sessions, display, placeOf, parentOf, groupOf, sameProject, applyPlaces, reportError }: Options) {
  const [open, setOpen] = useState<{ kind: OrganizeKind; chat: string } | null>(null);
  const [busy, setBusy] = useState(false);
  /** The group name typed or chosen, or the chat chosen to nest under. */
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(async (action: () => Promise<ChatPlaces>, onError: (message: string) => void): Promise<boolean> => {
    try {
      applyPlaces(await action());
      return true;
    } catch (failure) {
      onError(ipcErrorMessage(failure, 'The chat list could not be changed.'));
      return false;
    }
  }, [applyPlaces]);

  const menuItems = useCallback((chat: string): OrganizeMenuItem[] => {
    const place = placeOf(chat);
    return organizeEntries(place, place?.parent ? display(place.parent) : undefined).map(entry => ({
      id: entry.id,
      label: entry.label,
      run: () => {
        if (entry.opens) {
          setError(null);
          setText((entry.opens === 'group' ? place?.group : place?.parent) ?? '');
          setOpen({ kind: entry.opens, chat });
          return;
        }
        void call(() => (entry.id === 'leave-group' ? window.agentApi.setChatGroup(chat, null) : window.agentApi.nestChat(chat, null)), reportError);
      },
    }));
  }, [placeOf, display, call, reportError]);

  const dialog = useMemo((): OrganizeDialog | null => {
    if (!open) return null;
    const { kind, chat } = open;
    const inProject = (name: string) => sameProject(chat, name);
    const choices = kind === 'group'
      ? groupsInProject(sessions, groupOf, inProject).map(group => ({ value: group, label: group }))
      : nestCandidates(chat, sessions, parentOf, inProject).map(name => ({ value: name, label: display(name) }));
    return { kind, chat, chatTitle: display(chat), choices, current: kind === 'group' ? groupOf(chat) : parentOf(chat) };
  }, [open, sessions, groupOf, parentOf, sameProject, display]);

  const close = useCallback(() => { if (!busy) { setOpen(null); setError(null); } }, [busy]);

  /** Group dialog: the typed or chosen name (empty = no group). Nest dialog: the chosen chat. */
  const submit = useCallback(async () => {
    if (!open || busy) return;
    const value = text;
    const { kind, chat } = open;
    if (kind === 'group') {
      const parsed = parseChatGroup(value);
      if (!parsed.ok) { setError(parsed.reason); return; }
    } else if (!value) { setError('Choose the chat to nest it under.'); return; }
    setBusy(true);
    setError(null);
    const done = await call(() => (kind === 'group' ? window.agentApi.setChatGroup(chat, value) : window.agentApi.nestChat(chat, value)), setError);
    setBusy(false);
    if (done) setOpen(null);
  }, [open, busy, call, text]);

  return { menuItems, dialog, text, setText, busy, error, close, submit };
}
