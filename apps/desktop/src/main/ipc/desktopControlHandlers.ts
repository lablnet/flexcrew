import type { IpcMainInvokeEvent } from 'electron';
import {
  allowDesktopAppAlways,
  blockDesktopApp,
  loadDesktopControlPermissions,
  revokeDesktopApp,
  unblockDesktopApp,
} from '@flexcrew/core/services/desktopControl/appPermissionsStore.js';
import { desktopControlService } from '../desktopControl/desktopControlService.js';

export function registerDesktopControlHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void,
  getCurrentSessionName: () => string
): void {
  handle('desktop-control:status', async () => {
    const [available, permissions] = await Promise.all([
      desktopControlService.isAvailable(),
      desktopControlService.getPermissions(),
    ]);
    return {
      available,
      permissions,
      state: desktopControlService.getState(),
      appPermissions: loadDesktopControlPermissions(),
    };
  });

  handle('desktop-control:request-permissions', (_e, kinds: Array<'screen' | 'accessibility'>) => {
    return desktopControlService.requestPermissions(kinds);
  });

  handle('desktop-control:allow-app', (_e, appIdOrName: string) => {
    return allowDesktopAppAlways(appIdOrName);
  });

  handle('desktop-control:revoke-app', (_e, appIdOrName: string) => {
    return revokeDesktopApp(appIdOrName);
  });

  handle('desktop-control:block-app', (_e, appIdOrName: string) => {
    return blockDesktopApp(appIdOrName);
  });

  handle('desktop-control:unblock-app', (_e, appIdOrName: string) => {
    return unblockDesktopApp(appIdOrName);
  });

  handle('desktop-control:pause', () => {
    return desktopControlService.pause(getCurrentSessionName(), 'manual');
  });

  handle('desktop-control:resume', () => {
    return desktopControlService.resume(getCurrentSessionName());
  });

  handle('desktop-control:stop', () => {
    return desktopControlService.stop(getCurrentSessionName());
  });
}
