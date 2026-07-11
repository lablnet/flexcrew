import { contextBridge, ipcRenderer } from 'electron';

/*
 * Preload of the screenshot region overlay (a sandboxed, transparent window). It can only report
 * the dragged rectangle or a cancel. Like the Crew preload it imports nothing but `electron`, and
 * both channels must be listed in `CAPTURE_ALLOWED_CHANNELS` (main/ipcSecurity.ts).
 */
contextBridge.exposeInMainWorld('captureOverlay', {
  done: (rect: { x: number; y: number; width: number; height: number }) => ipcRenderer.invoke('capture:region-done', rect),
  cancel: () => ipcRenderer.invoke('capture:region-cancel'),
});
