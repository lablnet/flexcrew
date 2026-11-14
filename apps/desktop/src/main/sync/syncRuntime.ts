import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import { getStorageProvider } from '@flexcrew/core';
import { ChatSyncService } from '@flexcrew/core/services/sync/chatSyncService.js';
import { SyncEngine } from '@flexcrew/core/services/sync/syncEngine.js';
import { fileSyncState } from '@flexcrew/core/services/sync/syncStateFile.js';
import { sessionModeForName } from '@flexcrew/core/utils/sessionNames.js';
import { account, accountApiUrl, onAccountChanged } from '../account/accountRuntime.js';
import { appendCloudMessages, isChatLoaded, isRemoteChat } from '../agentHost.js';
import { getDesktopAppRoot } from '../desktopPaths.js';
import { desktopSettings } from '../settings/settingsService.js';
import { sendToPrimaryWindow } from '../windowRegistry.js';
import { chatTurnEnded } from './chatSyncEvents.js';
import { createSyncHistory } from './syncHistory.js';
import { createHttpSyncRemote } from './syncRemoteHttp.js';

/** A random id for this installation, kept so the cloud can tell this computer from another. */
function deviceId(): string {
  const file = join(getFlexCrewHome(), 'sync-device.json');
  try {
    const saved = (JSON.parse(readFileSync(file, 'utf8')) as { id?: unknown }).id;
    if (typeof saved === 'string' && saved) return saved;
  } catch { /* first run */ }
  const id = `desktop-${randomUUID()}`;
  mkdirSync(getFlexCrewHome(), { recursive: true });
  if (!existsSync(file)) writeFileSync(file, JSON.stringify({ id }), { mode: 0o600 });
  return id;
}

let service: ChatSyncService | null = null;

/** The sync service, or null when this build has no cloud address. */
export function getChatSync(): ChatSyncService | null { return service; }

/** Wires sync to the account, the stored chats and the agent host. Called once at startup. */
export function startChatSync(): void {
  if (service || !accountApiUrl) return;
  const sessions = () => getStorageProvider(getDesktopAppRoot()).sessions;
  const state = fileSyncState(join(getFlexCrewHome(), 'sync.json'));
  // A token the server no longer accepts (revoked elsewhere) means this computer is signed out, whatever the local expiry says.
  const remote = createHttpSyncRemote({ apiUrl: accountApiUrl, token: () => account.token(), device: deviceId(), onUnauthorized: () => void account.signOut() });
  const titles = new Map<string, string>();

  service = new ChatSyncService({
    engine: new SyncEngine({
      remote, state, history: createSyncHistory({ sessions: sessions(), isLoaded: isChatLoaded, appendLoaded: appendCloudMessages }),
      onStatus: (name) => service && sendToPrimaryWindow('sync:changed', { name, info: service.info(name) }),
    }),
    remote, state,
    signedIn: () => account.state().signedIn,
    isPrivate: () => !!desktopSettings.store.read().preferences.privateMode,
    isRemote: isRemoteChat,
    modeOf: sessionModeForName,
    chats: async () => {
      const list = await sessions().list();
      for (const c of list) titles.set(c.name, c.title ?? c.name);
      return list.map((c) => ({ name: c.name, title: c.title ?? c.name, archived: c.archived }));
    },
    titleOf: async (name) => titles.get(name) ?? (await sessions().list()).find((c) => c.name === name)?.title ?? 'Chat',
    changed: (name, info) => sendToPrimaryWindow('sync:changed', { name, info }),
  });

  chatTurnEnded.on((name) => service?.turnEnded(name));
  onAccountChanged((signedIn) => {
    void (async () => {
      // Another account on the same computer must not inherit the first one's cloud ids, nor upload its chats unasked.
      if (signedIn && state.claim(account.state().email)) {
        for (const chat of await Promise.resolve(sessions().list()).catch(() => [])) state.set(chat.name, { ...(state.get(chat.name) ?? {}), choice: 'device' });
      }
      await service?.announceAll();
      if (signedIn) await service?.syncAll();
    })();
  });
  service.start();
  if (account.state().signedIn) void service.syncAll();
}

export function stopChatSync(): void { service?.stop(); service = null; }
