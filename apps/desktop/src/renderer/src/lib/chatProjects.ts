/**
 * Which project a chat belongs to, for the chat list's header ("project name above, its chats
 * under it"). Pure: the host says where chats work (`ChatPlaces`), the app state says where the
 * open chat works, and this file turns that into projects.
 *
 * What a project is depends on the kind of chat:
 * - Code, Design, Diagram: the folder the chat works in (the repository, for a chat in a worktree;
 *   the folder on the machine, for a remote chat).
 * - Cowork: the Cowork project. A chat that is not a project's own chat belongs to the project
 *   whose folder it works in when exactly one project has that folder, otherwise to the folder.
 * - Finance: the workspace. A workspace has exactly one conversation, so the list is not narrowed.
 * - Chat, DataHub: nothing; these chats do not work in a folder.
 */
import type { ChatPlaces } from '../../../shared/chatPlaces.js';

export type ChatListTab = 'chat' | 'cowork' | 'code' | 'design' | 'diagram' | 'datahub' | 'finance' | 'server';
export type ProjectKind = 'folder' | 'cowork' | 'finance' | 'machine' | 'none';

/** The key of chats that have no project. */
export const NO_PROJECT = 'none';

export function projectKind(tab: ChatListTab): ProjectKind {
  if (tab === 'code' || tab === 'design' || tab === 'diagram') return 'folder';
  if (tab === 'cowork') return 'cowork';
  if (tab === 'finance') return 'finance';
  if (tab === 'server') return 'machine';
  return 'none';
}

/** What the list is called while every project is shown. */
export const allProjectsLabel = (kind: ProjectKind): string => (kind === 'folder' ? 'All folders' : kind === 'cowork' ? 'All projects' : kind === 'machine' ? 'All machines' : 'All chats');

/** Whether choosing a project narrows the list (Finance only names the open workspace). */
export const narrowsList = (kind: ProjectKind): boolean => kind === 'folder' || kind === 'cowork' || kind === 'machine';

export interface ProjectContext {
  tab: ChatListTab;
  places: ChatPlaces;
  coworkProjects: ReadonlyArray<{ id: string; name: string; workDir?: string }>;
  /** The open chat and where it works right now (newer than what the host recorded). */
  open?: { name: string; folder?: string | null; machine?: string };
  /** A chat's title, used to name a Finance workspace. */
  titleOf(name: string): string;
}

export interface ChatProject {
  key: string;
  name: string;
  /** The full folder, for a tooltip. */
  detail?: string;
  /** Chats that are not archived. */
  count: number;
  /** The newest chat's time. */
  updatedAt: string;
}

interface Listed { name: string; updatedAt: string; archived?: boolean }

/** A project as a chat resolves to it: its key, and how it is shown. */
interface ResolvedProject { key: string; name: string; detail?: string }

const COWORK_CHAT = /^cowork-(.+)$/;

/** The last part of a path, whichever separator it uses. */
export function folderName(folder: string): string {
  const parts = folder.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? folder;
}

const parentName = (folder: string): string => {
  const parts = folder.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 2] ?? '';
};

/** Folder and machine of a chat: the open chat's live folder wins, except that a worktree chat keeps its repository. */
function placeOf(name: string, ctx: ProjectContext): { folder?: string; machine?: string } {
  const recorded = ctx.places[name];
  if (ctx.open?.name !== name || recorded?.worktree) return recorded ?? {};
  return { folder: ctx.open.folder ?? undefined, machine: ctx.open.machine ?? recorded?.machine };
}

const noProject = (kind: ProjectKind): ResolvedProject => ({ key: NO_PROJECT, name: kind === 'cowork' ? 'No project' : kind === 'machine' ? 'No machine' : 'No folder' });

function folderProject(place: { folder?: string; machine?: string }, kind: ProjectKind): ResolvedProject {
  if (!place.folder) return noProject(kind);
  return place.machine
    ? { key: `remote:${place.machine}:${place.folder}`, name: `${folderName(place.folder)} (${place.machine})`, detail: `${place.machine}: ${place.folder}` }
    : { key: `folder:${place.folder}`, name: folderName(place.folder), detail: place.folder };
}

const coworkProject = (project: { id: string; name: string; workDir?: string }): ResolvedProject =>
  ({ key: `cowork:${project.id}`, name: project.name, detail: project.workDir });

/** The project a chat belongs to: the one place that decides it, so a key never has to be read back apart. */
function resolveProject(name: string, ctx: ProjectContext): ResolvedProject {
  const kind = projectKind(ctx.tab);
  if (kind === 'none') return noProject(kind);
  if (kind === 'finance') return { key: `finance:${name}`, name: ctx.titleOf(name) };
  const place = placeOf(name, ctx);
  if (kind === 'folder') return folderProject(place, kind);
  // A Server chat belongs to its machine; the folder there is always the user's home.
  if (kind === 'machine') return place.machine ? { key: `machine:${place.machine}`, name: place.machine, detail: place.folder } : noProject(kind);
  const ownId = COWORK_CHAT.exec(name)?.[1];
  const own = ownId ? ctx.coworkProjects.find(project => project.id === ownId) : undefined;
  if (own) return coworkProject(own);
  if (!place.folder) return noProject(kind);
  const owners = ctx.coworkProjects.filter(project => project.workDir === place.folder);
  return owners.length === 1 ? coworkProject(owners[0]!) : folderProject(place, kind);
}

export const projectKeyOf = (name: string, ctx: ProjectContext): string => resolveProject(name, ctx).key;

/**
 * The projects of a list, newest first, chats without one last. The open chat's project is always
 * listed, also before it has a saved chat. Two folders with the same name get their parent folder
 * added so they can be told apart.
 */
export function listProjects(sessions: readonly Listed[], ctx: ProjectContext): ChatProject[] {
  if (projectKind(ctx.tab) === 'none') return [];
  const byKey = new Map<string, ChatProject>();
  const touch = (resolved: ResolvedProject): ChatProject => {
    let project = byKey.get(resolved.key);
    if (!project) { project = { ...resolved, count: 0, updatedAt: '' }; byKey.set(resolved.key, project); }
    return project;
  };
  for (const session of sessions) {
    if (session.archived && session.name !== ctx.open?.name) continue;
    const project = touch(resolveProject(session.name, ctx));
    project.count += 1;
    if (session.updatedAt > project.updatedAt) project.updatedAt = session.updatedAt;
  }
  if (ctx.open) touch(resolveProject(ctx.open.name, ctx));
  const projects = [...byKey.values()];
  const sameName = (project: ChatProject) => projects.filter(other => other.name === project.name).length > 1;
  const named = projects.map(project => (
    project.detail && project.key.startsWith('folder:') && sameName(project) && parentName(project.detail)
      ? { ...project, name: `${project.name} · ${parentName(project.detail)}` }
      : project
  ));
  return named.sort((a, b) => (
    a.key === NO_PROJECT ? 1 : b.key === NO_PROJECT ? -1 : b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name)
  ));
}

/** The chats the list shows: all of them, or the ones of the open chat's project. */
export function chatsInScope<T extends Listed>(sessions: readonly T[], ctx: ProjectContext, showAll: boolean): T[] {
  if (showAll || !narrowsList(projectKind(ctx.tab)) || !ctx.open) return [...sessions];
  const current = projectKeyOf(ctx.open.name, ctx);
  return sessions.filter(session => projectKeyOf(session.name, ctx) === current);
}

/** The chat to open when a project is chosen: its newest chat, an archived one only when it has no other. */
export function latestChatOf<T extends Listed>(sessions: readonly T[], ctx: ProjectContext, key: string): T | undefined {
  const own = sessions.filter(session => projectKeyOf(session.name, ctx) === key);
  const newest = (list: T[]) => list.reduce<T | undefined>((best, item) => (!best || item.updatedAt > best.updatedAt ? item : best), undefined);
  return newest(own.filter(session => !session.archived)) ?? newest(own);
}

export interface ProjectHeader {
  title: string;
  /** Tooltip: the folder, or what the header means. */
  detail: string;
  /** False where there is nothing to switch between. */
  hasSwitcher: boolean;
  /** The project whose chats are listed; null while all chats are. */
  currentKey: string | null;
}

/** What the header above the list says. */
export function projectHeader(projects: readonly ChatProject[], ctx: ProjectContext, showAll: boolean): ProjectHeader {
  const kind = projectKind(ctx.tab);
  if (kind === 'none') return { title: 'All chats', detail: 'These chats do not belong to a project.', hasSwitcher: false, currentKey: null };
  const key = ctx.open ? projectKeyOf(ctx.open.name, ctx) : null;
  const current = projects.find(project => project.key === key);
  if (!current || (showAll && narrowsList(kind))) {
    return { title: allProjectsLabel(kind), detail: 'Every project, each with its chats', hasSwitcher: projects.length > 0, currentKey: null };
  }
  return { title: current.name, detail: current.detail ?? current.name, hasSwitcher: true, currentKey: current.key };
}

/** What the app state says about the open chat, as far as projects go. */
export interface OpenChatState {
  codeWorkspaceFolder?: string | null;
  designWorkspaceFolder?: string | null;
  diagramWorkspaceFolder?: string | null;
  coworkWorkspaceFolder?: string | null;
  remote?: { machine: string; folder: string };
  worktree?: { enabled: boolean };
}

/** Where the open chat works right now, for the kind of chat the list shows. */
export function openChatPlace(tab: ChatListTab, state: OpenChatState): { folder?: string | null; machine?: string; worktree?: boolean } {
  if (tab === 'code') {
    return state.remote
      ? { folder: state.remote.folder, machine: state.remote.machine, worktree: !!state.worktree?.enabled }
      : { folder: state.codeWorkspaceFolder, worktree: !!state.worktree?.enabled };
  }
  if (tab === 'design') return { folder: state.designWorkspaceFolder };
  if (tab === 'diagram') return { folder: state.diagramWorkspaceFolder };
  if (tab === 'cowork') return { folder: state.coworkWorkspaceFolder };
  if (tab === 'server') return state.remote ? { folder: state.remote.folder, machine: state.remote.machine } : {};
  return {};
}

/** Finance chats by name, each with the name of its workspace (a workspace's chat is `finance-<id>`). */
export function financeChatNames(workspaces: ReadonlyArray<{ id: string; name: string }>): Record<string, string> {
  return Object.fromEntries(workspaces.map(workspace => [`finance-${workspace.id}`, workspace.name]));
}
