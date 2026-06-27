import { BrowserWindow, type IpcMainInvokeEvent } from 'electron';

type Handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Window chrome handlers. The renderer owns theming; main only mirrors the canvas color natively. */
export function registerWindowHandlers(handle: Handle): void {
  handle('window:set-background', (event, color: unknown) => {
    // Validate at the IPC boundary: never pass arbitrary strings to the native layer.
    if (typeof color !== 'string' || !HEX_COLOR.test(color)) throw new Error('Invalid window background color.');
    BrowserWindow.fromWebContents(event.sender)?.setBackgroundColor(color);
  });
}
