import type { IpcMainInvokeEvent } from 'electron';
import { getStorageProvider } from '@flexcrew/core/services/storage/factory.js';
import {
  getQualitySettings,
  saveQualitySettings,
} from '@flexcrew/core/services/datahub/quality/settings.js';

function getDataHubStore() {
  return getStorageProvider().datahub.getRawStore!();
}

/** Keep policy editing a trusted user action; running templates reuse the policy without asking the agent to enforce it. */
export function registerQualityHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void,
  requireActive: (name: string) => void,
  onChange?: () => void
): void {
  handle('datahub:quality-settings', (_event, id: string) =>
    getQualitySettings(getDataHubStore(), id)
  );
  handle(
    'datahub:quality-save',
    (_event, name: string, id: string, rules: unknown, revision: string) => {
      requireActive(name);
      const template = saveQualitySettings(getDataHubStore(), id, rules, revision);
      onChange?.();
      return template;
    }
  );
}
