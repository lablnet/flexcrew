import { DataHubScheduleInputSchema } from '@flexcrew/core/types/datahubSchedule.js';
import type { IpcMainInvokeEvent } from 'electron';
import { getStorageProvider } from '@flexcrew/core/services/storage/factory.js';
import {
  scheduledAlertChanges,
  templateScheduleFields,
} from '@flexcrew/core/services/datahub/schedules/service.js';
import { getDataHubScheduleRunner, type DataHubScheduleRunner } from '../datahub/scheduleRunner.js';

function getDataHubStore() {
  return getStorageProvider().datahub.getRawStore?.();
}

type Handle = (
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: any[]) => any
) => void;
/** Keep schedule management in trusted application IPC; agent tools cannot create alerts or enable recurring work. */
export function registerDataHubScheduleHandlers(
  handle: Handle,
  getState: () => { agentMode: string; sessionName: string } | null,
  runner: () => DataHubScheduleRunner = getDataHubScheduleRunner
): void {
  const active = (name: string) => {
    const state = getState();
    if (state?.agentMode !== 'datahub' || state.sessionName !== name)
      throw new Error('The requested DataHub chat is not active.');
  };
  /** Existing definitions are global resources identified by schedule ID; only creating or rebinding a browser session requires an active chat. */
  const manage = (_name: string, id: string) => {
    const schedule = getStorageProvider().datahub.schedules.get(id);
    if (!schedule) throw new Error('Scheduled template not found.');
    return schedule;
  };
  handle('datahub:schedule-state', () => runner().state());
  handle('datahub:schedule-fields', (_event, id: string) =>
    templateScheduleFields(getDataHubStore(), id)
  );
  handle('datahub:schedule-save', (_event, name: string, input: unknown) => {
    const settings = DataHubScheduleInputSchema.parse(input);
    const existing = getStorageProvider().datahub.schedules.forTemplate(settings.templateId);
    if (existing && !settings.useCurrentSession) manage(name, existing.id);
    else active(name);
    return runner().save(name, settings);
  });
  handle('datahub:schedule-delete', (_event, name: string, id: string) => {
    manage(name, id);
    runner().remove(id);
  });
  handle('datahub:schedule-run', (_event, name: string, id: string) => {
    manage(name, id);
    const host = runner();
    if (!getStorageProvider().datahub.schedules.get(id)) throw new Error('Scheduled template not found.');
    if (host.state().pendingIds.includes(id))
      throw new Error('This scheduled run is already queued or running.');
    // IPC acknowledges acceptance; progress and terminal outcomes arrive through persisted state events.
    void host.enqueue(id).catch((error) => console.error('DataHub schedule could not run:', error));
    return { queued: true };
  });
  handle('datahub:schedule-cancel', (_event, name: string, id: string) => {
    manage(name, id);
    runner().cancel(id);
  });
  handle('datahub:schedule-browser', (_event, name: string, id: string) => {
    manage(name, id);
    return runner().open(id);
  });
  handle('datahub:alert-read', (_event, id?: string) => {
    if (id === undefined) getStorageProvider().datahub.schedules.acknowledgeAll();
    else getStorageProvider().datahub.schedules.acknowledge(id);
    runner().changed();
  });
  handle('datahub:alert-changes', (_event, id: string) =>
    scheduledAlertChanges(getDataHubStore(), id)
  );
}
