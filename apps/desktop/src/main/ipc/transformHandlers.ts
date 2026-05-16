import type { IpcMainInvokeEvent } from 'electron';
import { getDatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';
import {
  getTransformSettings,
  saveTransformSettings,
} from '@flexcrew/core/services/datahub/transforms/settings.js';

/** Keep field cleaning configuration a trusted user action with revision protection. */
export function registerTransformHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void,
  requireActive: (name: string) => void,
  onChange?: () => void
): void {
  handle('datahub:transform-settings', (_event, id: string) =>
    getTransformSettings(getDatasetStore(), id)
  );
  handle(
    'datahub:transform-save',
    (_event, name: string, id: string, transforms: unknown, revision: string) => {
      requireActive(name);
      const template = saveTransformSettings(getDatasetStore(), id, transforms, revision);
      onChange?.();
      return template;
    }
  );
}

