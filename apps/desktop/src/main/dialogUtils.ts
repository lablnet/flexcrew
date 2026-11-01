import {
  dialog,
  BrowserWindow,
  type IpcMainInvokeEvent,
  type OpenDialogOptions,
} from 'electron';

export function parentFromEvent(event: IpcMainInvokeEvent): BrowserWindow | undefined {
  const fromSender = BrowserWindow.fromWebContents(event.sender);
  if (fromSender && !fromSender.isDestroyed()) {
    return fromSender;
  }
  const focused = BrowserWindow.getFocusedWindow();
  if (focused && !focused.isDestroyed()) {
    return focused;
  }
  return BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
}

/** Same pattern as attachment pickers — no focus()/show() before dialog (breaks macOS sheets). */
export async function showOpenDialog(
  parent: BrowserWindow | undefined,
  options: OpenDialogOptions,
) {
  return parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options);
}

export async function pickDirectoryFromEvent(
  event: IpcMainInvokeEvent,
  title: string,
  properties: OpenDialogOptions['properties'] = ['openDirectory'],
): Promise<string | null> {
  const result = await showOpenDialog(parentFromEvent(event), { title, properties });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0]!;
}

export async function pickDirectoriesFromEvent(
  event: IpcMainInvokeEvent,
  title: string,
): Promise<string[]> {
  const result = await showOpenDialog(parentFromEvent(event), {
    title,
    properties: ['openDirectory', 'multiSelections'],
  });
  if (result.canceled || result.filePaths.length === 0) return [];
  return result.filePaths;
}

export async function pickDirectoryWithParent(
  parent: BrowserWindow | null | undefined,
  title: string,
  properties: OpenDialogOptions['properties'] = ['openDirectory'],
): Promise<string | null> {
  const result = await showOpenDialog(parent ?? undefined, { title, properties });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0]!;
}

/** Shows a native single-file picker (including dotfiles such as `~/.ssh/*`) and returns the chosen path. */
export async function pickFileFromEvent(
  event: IpcMainInvokeEvent,
  title: string,
): Promise<string | null> {
  const result = await showOpenDialog(parentFromEvent(event), {
    title,
    properties: ['openFile', 'showHiddenFiles'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0]!;
}