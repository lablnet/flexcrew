/**
 * The one place that gives the chat places rules (`chatPlacesHost.ts`) their real stores: the
 * record file, the disk, and the project stores older chats are looked up in. The caller supplies
 * what only the agent host knows (worktrees and remote chats).
 */
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { getFlexCrewHome, listProjectStores } from '@flexcrew/core/paths/flexcrewPaths.js';
import { findChatFolders } from '@flexcrew/core/services/sessions/chatPlaceBackfill.js';
import { ChatPlaceStore } from '@flexcrew/core/services/sessions/chatPlaces.js';
import { sessionModeForName } from '@flexcrew/core/utils/sessionNames.js';
import { getDesktopAppRoot } from '../desktopPaths.js';
import { createChatPlacesHost, type ChatPlacesDeps } from './chatPlacesHost.js';

const isDirectory = (folder: string): boolean => {
  try { return statSync(folder).isDirectory(); } catch { return false; }
};

export function createChatPlaces(known: Pick<ChatPlacesDeps, 'worktrees' | 'remotes'>) {
  const home = getFlexCrewHome();
  /** Exists once chats from before `chat-places.json` have been given their project. */
  const backfilledMarker = join(home, 'chat-places.backfilled');
  return createChatPlacesHost({
    ...known,
    store: new ChatPlaceStore(join(home, 'chat-places.json')),
    appRoot: getDesktopAppRoot,
    isDirectory,
    modeOf: sessionModeForName,
    findFolders: wanted => findChatFolders(wanted, {
      stores: () => listProjectStores().map(store => ({
        projectRoot: store.projectRoot, updatedAt: store.updatedAt,
        stateFile: join(home, 'projects', store.slug, 'langgraph', 'checkpoints.json'),
      })),
      ignore: folder => folder === resolve(getDesktopAppRoot()),
      isDirectory,
    }),
    backfilled: () => existsSync(backfilledMarker),
    markBackfilled: () => writeFileSync(backfilledMarker, new Date().toISOString()),
  });
}
