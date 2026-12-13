import type { IpcHandle } from './ipcTypes.js';
import type { FlexPilotHost } from '../flexPilot/flexPilotHost.js';

/** Flex Pilot routes. The window only asks; the host checks every argument and owns the run. */
export function registerFlexPilotHandlers(handle: IpcHandle, pilot: FlexPilotHost): void {
  handle('flex-pilot:state', () => pilot.state());
  handle('flex-pilot:start', (_event, request: unknown) => pilot.start(request));
  handle('flex-pilot:stop', () => pilot.stop());
  handle('flex-pilot:steer', (_event, id: unknown, text: unknown) => pilot.steer(id, text));
  handle('flex-pilot:readiness', () => pilot.readiness());
  handle('flex-pilot:notes', () => pilot.notes());
  handle('flex-pilot:notes-instructions', (_event, text: unknown) => pilot.setInstructions(text));
  handle('flex-pilot:notes-add', (_event, app: unknown, text: unknown) => pilot.addAppNote(app, text));
  handle('flex-pilot:notes-remove', (_event, app: unknown, index: unknown) => pilot.removeAppNote(app, index));
  handle('flex-pilot:notes-reset', () => pilot.resetNotes());
  handle('flex-pilot:history', () => pilot.history());
  handle('flex-pilot:history-clear', () => pilot.clearHistory());
  handle('flex-pilot:replay', (_event, id: unknown) => pilot.replay(id));
  handle('flex-pilot:answer', (_event, id: unknown, approved: unknown) => pilot.answer(id, approved));
  // From a live voice call (the call engines run in this window).
  handle('flex-pilot:call-task', (_event, task: unknown, mode: unknown, app: unknown) => pilot.callTask(task, mode, app));
  handle('flex-pilot:call-stop', () => pilot.callStop());
  handle('flex-pilot:call-ended', () => pilot.callEnded());
}
