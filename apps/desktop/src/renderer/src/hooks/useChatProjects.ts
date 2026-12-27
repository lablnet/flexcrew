import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import { filterSessionsForTab } from '@flexcrew/core/utils/sessionNames.js';
import type { ChatPlaces } from '../../../shared/chatPlaces.js';
import {
  NO_PROJECT, allProjectsLabel, financeChatNames, chatsInScope, latestChatOf, listProjects, narrowsList, projectHeader, projectKeyOf, projectKind,
  type ChatListTab, type ProjectContext,
} from '../lib/chatProjects.js';
import { showAllProjectsFlag } from '../lib/chatListPrefs.js';

/** Where the open chat works right now, as the app state knows it. */
export interface OpenChatPlace {
  folder?: string | null;
  machine?: string;
  /** The open chat works in a worktree of its own. */
  worktree?: boolean;
}

export interface ProjectMenuItem {
  id: string;
  label: string;
  title?: string;
  hint?: string;
  checked?: boolean;
  separatorBefore?: boolean;
  run: () => void;
}

interface Options {
  tab: ChatListTab;
  /** The chats of this tab. */
  sessions: SessionMeta[];
  activeSession: string;
  coworkProjects: CoworkProject[];
  openPlace?: OpenChatPlace;
  display(name: string): string;
  onSelect(name: string): void;
  onNew(options?: { keepWorkspace?: boolean }): void;
  onManageProjects?(): void;
}

const NO_PLACES: ChatPlaces = {};

/**
 * The project header of the chat list: which project each chat belongs to, the chats of the open
 * chat's project, and what the project switcher offers. Choosing a project opens its newest chat,
 * because a kind of chat has one current folder and the open chat decides it.
 */
export function useChatProjects({ tab, sessions, activeSession, coworkProjects, openPlace, display, onSelect, onNew, onManageProjects }: Options) {
  const [places, setPlaces] = useState<ChatPlaces>(NO_PLACES);
  const [financeNames, setFinanceNames] = useState<Record<string, string>>({});
  const flag = showAllProjectsFlag(tab);
  const showAll = useSyncExternalStore(flag.subscribe, flag.get);
  const kind = projectKind(tab);

  // The host's record changes when a chat runs a turn, is forked or deleted: all of those change the list too.
  useEffect(() => {
    let current = true;
    void window.agentApi.listChatPlaces().then(next => { if (current) setPlaces(next); }, () => undefined);
    return () => { current = false; };
  }, [sessions, activeSession, openPlace?.folder, openPlace?.worktree]);

  // A Finance chat is named after its workspace.
  useEffect(() => {
    if (kind !== 'finance') return undefined;
    let current = true;
    void window.agentApi.listFinanceWorkspaces().then(list => {
      if (current) setFinanceNames(financeChatNames(list));
    }, () => undefined);
    return () => { current = false; };
  }, [kind, sessions]);

  const context = useMemo((): ProjectContext => {
    // The open chat counts only when it is a chat of this list.
    const openHere = filterSessionsForTab(tab, [{ name: activeSession, updatedAt: '', messageCount: 0 }]).length > 0;
    return {
      tab, places, coworkProjects,
      open: openHere ? { name: activeSession, folder: openPlace?.folder, machine: openPlace?.machine } : undefined,
      titleOf: name => financeNames[name] ?? display(name),
    };
  }, [tab, places, coworkProjects, activeSession, openPlace?.folder, openPlace?.machine, financeNames, display]);

  const projects = useMemo(() => listProjects(sessions, context), [sessions, context]);
  const header = useMemo(() => projectHeader(projects, context, showAll), [projects, context, showAll]);
  const scoped = useMemo(() => chatsInScope(sessions, context, showAll), [sessions, context, showAll]);

  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const openMenu = useCallback((x: number, y: number) => setMenu({ x, y }), []);
  const closeMenu = useCallback(() => setMenu(null), []);

  const menuItems = useMemo((): ProjectMenuItem[] => {
    const narrows = narrowsList(kind);
    const items: ProjectMenuItem[] = projects.map(project => ({
      id: project.key,
      label: project.name,
      title: project.detail,
      hint: narrows ? String(project.count) : undefined,
      checked: project.key === header.currentKey,
      run: () => {
        flag.set(false);
        const chat = latestChatOf(sessions, context, project.key);
        if (chat && chat.name !== activeSession) onSelect(chat.name);
      },
    }));
    if (!narrows) return items;
    items.unshift({ id: 'all', label: allProjectsLabel(kind), title: 'List every project with its chats', checked: header.currentKey === null, run: () => flag.set(true) });
    if (items[1]) items[1] = { ...items[1], separatorBefore: true };
    items.push({
      id: 'new-elsewhere', separatorBefore: true,
      label: kind === 'cowork' ? 'New chat outside a project' : 'New chat in another folder',
      title: kind === 'cowork' ? 'Start a chat that belongs to no project' : 'Start a chat and choose its folder in the message box',
      run: () => onNew(),
    });
    if (kind === 'cowork' && onManageProjects) items.push({ id: 'manage', label: 'Manage projects…', run: onManageProjects });
    return items;
  }, [kind, projects, header.currentKey, sessions, context, activeSession, flag, onSelect, onNew, onManageProjects]);

  /** "+": a new chat in the open chat's project (it appears under that project); without one, a chat without a project. */
  const openKey = context.open ? projectKeyOf(context.open.name, context) : NO_PROJECT;
  const newChat = useCallback(() => {
    onNew(narrowsList(kind) && openKey !== NO_PROJECT ? { keepWorkspace: true } : undefined);
  }, [kind, openKey, onNew]);

  /** While every project is shown, the list is laid out as one section per project. */
  const sections = useMemo(
    () => (narrowsList(kind) && header.currentKey === null ? { groups: projects, keyOf: (name: string) => projectKeyOf(name, context) } : undefined),
    [kind, header.currentKey, projects, context],
  );

  /** The chat works on a branch of its own. */
  const onOwnBranch = useCallback(
    (name: string) => !!places[name]?.worktree || (name === activeSession && !!openPlace?.worktree),
    [places, activeSession, openPlace?.worktree],
  );
  /** The chat a chat was forked from, if the host knows. */
  const parentOf = useCallback((name: string) => places[name]?.parent, [places]);
  /** The group the user put a chat in. */
  const groupOf = useCallback((name: string) => places[name]?.group, [places]);
  const placeOf = useCallback((name: string) => places[name], [places]);
  /** Whether two chats belong to the same project. */
  const sameProject = useCallback((a: string, b: string) => projectKeyOf(a, context) === projectKeyOf(b, context), [context]);
  /** The places the host returned after the user grouped or nested a chat. */
  const applyPlaces = useCallback((next: ChatPlaces) => setPlaces(next), []);

  return {
    header, projects, sections, sessions: scoped, narrowed: narrowsList(kind) && header.currentKey !== null,
    menu, openMenu, closeMenu, menuItems, newChat, onOwnBranch, parentOf, groupOf, placeOf, sameProject, applyPlaces,
  };
}
