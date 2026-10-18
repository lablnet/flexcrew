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

  handle('desktop-control:request-permissions', (_e, kinds: unknown) => {
    if (!Array.isArray(kinds) || !kinds.every((k): k is 'screen' | 'accessibility' => k === 'screen' || k === 'accessibility')) {
      throw new Error('Invalid permission request kinds.');
    }
    return desktopControlService.requestPermissions(kinds);
  });

  const requireAppId = (value: unknown): string => {
    if (typeof value !== 'string' || !value.trim() || value.length > 256) throw new Error('Invalid application identifier.');
    return value;
  };

  handle('desktop-control:allow-app', (_e, appIdOrName: unknown) => {
    return allowDesktopAppAlways(requireAppId(appIdOrName));
  });

  handle('desktop-control:revoke-app', (_e, appIdOrName: unknown) => {
    return revokeDesktopApp(requireAppId(appIdOrName));
  });

  handle('desktop-control:block-app', (_e, appIdOrName: unknown) => {
    return blockDesktopApp(requireAppId(appIdOrName));
  });

  handle('desktop-control:unblock-app', (_e, appIdOrName: unknown) => {
    return unblockDesktopApp(requireAppId(appIdOrName));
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
