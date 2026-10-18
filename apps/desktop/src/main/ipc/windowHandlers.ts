import type { IpcHandle } from './ipcTypes.js';
import { BrowserWindow } from 'electron';



const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Window chrome handlers. The renderer owns theming; main only mirrors the canvas color natively. */
export function registerWindowHandlers(handle: IpcHandle): void {
  handle('window:set-background', (event, color: unknown) => {
    // Validate at the IPC boundary: never pass arbitrary strings to the native layer.
    if (typeof color !== 'string' || !HEX_COLOR.test(color)) throw new Error('Invalid window background color.');
    BrowserWindow.fromWebContents(event.sender)?.setBackgroundColor(color);
  });
}
