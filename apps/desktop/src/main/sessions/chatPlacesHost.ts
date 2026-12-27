/**
 * Keeps the record of where chats work (see core `services/sessions/chatPlaces.ts`) and answers the
 * chat list's question "which project does each chat belong to". Rules only; `agentHost.ts` wires
 * the stores in.
 */
import * as path from 'node:path';
import type { ChatPlace } from '@flexcrew/core/services/sessions/chatPlaces.js';
import type { ChatPlaces } from '../../shared/chatPlaces.js';

/** Chat kinds that work in a folder the user chose. */
const FOLDER_MODES: readonly string[] = ['build', 'cowork', 'design', 'diagram'];

export interface ChatPlacesDeps {
  store: {
    get(sessionName: string): ChatPlace | null;
    all(): Record<string, ChatPlace>;
    setFolder(sessionName: string, folder: string): void;
    setParent(child: string, parent: string, options?: { nested?: boolean }): void;
    clearParent(child: string): void;
    setGroup(sessionName: string, group: string | null): void;
    remove(sessionName: string): void;
  };
  /** FlexCrew's own folder: a chat that works there has no project. */
  appRoot(): string;
  /** Chats that work in a worktree of their own, with the repository it belongs to. */
  worktrees(): ReadonlyArray<{ sessionName: string; repoRoot: string }>;
  /** Chats that work on another machine. */
  remotes(): Readonly<Record<string, { machine: string; folder: string }>>;
  isDirectory(folder: string): boolean;
  /** The kind of a chat, from its name. */
  modeOf(sessionName: string): string;
  /** Looks up where chats from before this record worked (core `chatPlaceBackfill.ts`). */
  findFolders(wanted: ReadonlySet<string>): Promise<Record<string, string>>;
  /** Whether that lookup has been done on this computer, and remembering that it has. */
  backfilled(): boolean;
  markBackfilled(): void;
}

export function createChatPlacesHost(deps: ChatPlacesDeps) {
  const repoOf = (sessionName: string) => deps.worktrees().find(entry => entry.sessionName === sessionName)?.repoRoot;
  let backfill: Promise<void> | null = null;

  return {
    /**
     * A turn started: remember the folder the chat works in. A chat on another machine and a chat
     * without a folder are left alone. Never throws: a list that lacks one project must not stop a turn.
     */
    record(sessionName: string, mode: string, root: string): void {
      try {
        if (!FOLDER_MODES.includes(mode) || deps.remotes()[sessionName]) return;
        const folder = path.resolve(repoOf(sessionName) ?? root);
        if (folder === path.resolve(deps.appRoot())) return;
        deps.store.setFolder(sessionName, folder);
      } catch {
        // The chat is listed without a project.
      }
    },

    /** `child` was forked from `parent`. Never throws, for the same reason. */
    recordFork(parent: string, child: string): void {
      try { deps.store.setParent(child, parent); } catch { /* the fork is listed on its own */ }
    },

    /** `child` was started by `parent` as a nested chat. Never throws. */
    recordNested(parent: string, child: string): void {
      try { deps.store.setParent(child, parent, { nested: true }); } catch { /* the chat is listed on its own */ }
    },

    /** The user put a chat in a named group within its project, or (null) took it out. Throws a reason the list can show. */
    setGroup(sessionName: string, group: string | null): void {
      deps.store.setGroup(sessionName, group);
    },

    /**
     * The user nested `child` under `parent`, or (null) listed it on its own again. Only between chats
     * of the same kind, so what an agent may read of other chats is unchanged, and never under one of
     * its own chats. A chat an agent started stays marked as nested.
     */
    nestUnder(child: string, parent: string | null): void {
      if (parent === null) { deps.store.clearParent(child); return; }
      if (deps.modeOf(child) !== deps.modeOf(parent)) throw new Error('A chat can be nested only under a chat of the same kind.');
      deps.store.setParent(child, parent, deps.store.get(child)?.nested ? { nested: true } : {});
    },

    /** Whether a chat was started by another chat as a nested chat. */
    isNested(sessionName: string): boolean {
      try { return deps.store.get(sessionName)?.nested === true; } catch { return false; }
    },

    /** The folder a chat should open in again, when it is still there. */
    folderToRestore(sessionName: string): string | null {
      const folder = deps.store.get(sessionName)?.folder;
      return folder && deps.isDirectory(folder) ? folder : null;
    },

    /**
     * Once per computer: give chats from before this record the project they worked in, so they
     * are not listed as having no folder. Only chats without a recorded folder are touched. A
     * failed lookup is tried again the next time the app starts. Never throws.
     */
    backfillOnce(sessionNames: readonly string[]): Promise<void> {
      backfill ??= (async () => {
        try {
          if (deps.backfilled()) return;
          const known = deps.store.all();
          const remote = deps.remotes();
          const wanted = new Set(sessionNames.filter(name => FOLDER_MODES.includes(deps.modeOf(name)) && !known[name]?.folder && !remote[name]));
          for (const [name, folder] of Object.entries(await deps.findFolders(wanted))) {
            if (wanted.has(name)) deps.store.setFolder(name, repoOf(name) ?? folder);
          }
          deps.markBackfilled();
        } catch {
          // Those chats stay without a project until the next start.
        }
      })();
      return backfill;
    },

    /** Everything known, for the chat list. */
    list(): ChatPlaces {
      const places: ChatPlaces = Object.create(null);
      for (const [name, place] of Object.entries(deps.store.all())) places[name] = { ...place };
      // A worktree names its repository even for a chat that has not run a turn since this record exists.
      for (const { sessionName, repoRoot } of deps.worktrees()) places[sessionName] = { ...places[sessionName], folder: repoRoot, worktree: true };
      for (const [name, remote] of Object.entries(deps.remotes())) {
        const linked = places[name];
        // A remote chat in a worktree keeps the repository as its project; otherwise it is the folder on the machine.
        places[name] = { ...linked, folder: linked?.worktree && linked.folder ? linked.folder : remote.folder, machine: remote.machine };
      }
      return places;
    },

    forget(sessionName: string): void {
      try { deps.store.remove(sessionName); } catch { /* nothing to forget */ }
    },
  };
}
