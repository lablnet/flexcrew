import type { IpcHandle } from './ipcTypes.js';
import type { FlexPilotHost } from '../flexPilot/flexPilotHost.js';

/** Flex Pilot routes. The window only asks; the host checks every argument and owns the run. */
export function registerFlexPilotHandlers(handle: IpcHandle, pilot: FlexPilotHost): void {
  handle('flex-pilot:state', () => pilot.state());
  handle('flex-pilot:start', (_event, request: unknown) => pilot.start(request));
  handle('flex-pilot:stop', () => pilot.stop());
  handle('flex-pilot:answer', (_event, id: unknown, approved: unknown) => pilot.answer(id, approved));
}
