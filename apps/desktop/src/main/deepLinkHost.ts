/**
 * Electron adapter for `openDeepLink`: real folders, the confirmation dialog and the agent host.
 * Kept apart from `deepLinks.ts` so the rules can be tested without Electron.
 */
import { promises as fs } from 'fs';
import { dialog, type BrowserWindow } from 'electron';
import { setCodeWorkspaceFolder } from '@flexcrew/core/services/workspace/codeWorkspace.js';
import { createSession, getCurrentState, isHostBusy, listSessions } from './agentHost.js';
import { account } from './account/accountRuntime.js';
import type { DeepLinkDeps } from './deepLinks.js';

interface WindowAccess {
  focus(): unknown;
  send(channel: string, payload: unknown): void;
  window(): BrowserWindow | null;
}

export function createDesktopDeepLinkDeps(access: WindowAccess): DeepLinkDeps {
  const showMessage = (options: Electron.MessageBoxOptions) => {
    const parent = access.window();
    return parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options);
  };

  return {
    async resolveDirectory(folder) {
      try {
        const real = await fs.realpath(folder);
        return (await fs.stat(real)).isDirectory() ? real : null;
      } catch {
        return null;
      }
    },
    async confirmFolder(folder) {
      const { response } = await showMessage({
        type: 'question',
        buttons: ['Open folder', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        message: 'Open this folder in a new Code chat?',
        detail: `${folder}\n\nA link asked FlexCrew to use this folder as the Code workspace. Only continue if you trust the folder.`,
      });
      return response === 0;
    },
    isReady: () => !!getCurrentState(),
    isBusy: isHostBusy,
    sessionExists: async name => (await listSessions()).some(session => session.name === name),
    async openCodeChat(folder) {
      if (folder) setCodeWorkspaceFolder(folder);
      // With a folder the new chat must keep it; without one this is the usual "New chat".
      await createSession('build', undefined, { keepWorkspace: !!folder });
    },
    completeSignIn: (code, state) => account.complete(code, state),
    focus: () => { access.focus(); },
    deliver: action => access.send('deep-link:open', action),
    refuse: message => { void showMessage({ type: 'info', buttons: ['OK'], message: 'Link not opened', detail: message }); },
  };
}
