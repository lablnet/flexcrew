import type { IpcMainInvokeEvent } from 'electron';
import type { BackgroundBrowserHost } from '../browser/backgroundBrowserHost.js';

type Handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

/** Chat names come from the renderer; accept only a plain bounded string. */
function requireSessionName(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 200) throw new Error('Invalid chat name.');
  return value;
}

/**
 * Lets the app window ask whether a chat's browser is working out of view. Nothing here drives the
 * page: the user uses the browser pane's own controls, and the agent uses its tool.
 */
export function registerBackgroundBrowserHandlers(handle: Handle, host: BackgroundBrowserHost): void {
  handle('background-browser:state', (_event, name: unknown) => host.state(requireSessionName(name)));
}
