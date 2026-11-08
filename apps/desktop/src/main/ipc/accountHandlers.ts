import type { IpcHandle } from './ipcTypes.js';
import { account } from '../account/accountRuntime.js';

/** Sign-in of this computer to the user's FlexCrew account. Every call is the user's own click; no token is returned. */
export function registerAccountIpcHandlers(handle: IpcHandle): void {
  handle('account:state', () => account.state());
  handle('account:sign-in', () => account.start());
  handle('account:cancel', () => account.cancel());
  handle('account:sign-out', () => account.signOut());
}
