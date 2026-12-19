import { contextBridge, ipcRenderer } from 'electron';
import type { ChatWindowApi } from '../shared/types/chatWindow.js';

/*
 * Scoped preload surface for a window that shows one chat (principle of least privilege).
 *
 * The window is sandboxed, so this file imports nothing but `electron` (types are erased) and stays
 * self-contained. It never names a chat: the host knows which chat the window is bound to.
 * Every channel invoked here must be listed in `CHAT_WINDOW_ALLOWED_CHANNELS` (main/ipcSecurity.ts).
 */
const chatWindowApi: ChatWindowApi = {
  getState: () => ipcRenderer.invoke('chat-window:state'),
  send: (text: string, attachments?: unknown[]) => ipcRenderer.invoke('chat-window:send', text, attachments),
  stage: (blobs: Array<{ name: string; mimeType?: string; data: string }>) => ipcRenderer.invoke('chat-window:stage', blobs),
  steer: (id, text, attachments) => ipcRenderer.invoke('chat-window:steer', id, text, attachments),
  withdrawSteer: (id: string) => ipcRenderer.invoke('chat-window:withdraw-steer', id),
  interrupt: () => ipcRenderer.invoke('chat-window:interrupt'),
  approve: (id: string, choice: 'once' | 'always' | 'deny') => ipcRenderer.invoke('chat-window:approve', id, choice),
  openInApp: () => ipcRenderer.invoke('chat-window:open-in-app'),
  onEvent: (cb: (event: { channel: string; payload: unknown }) => void) => {
    const listener = (_event: unknown, data: { channel: string; payload: unknown }) => cb(data);
    ipcRenderer.on('chat-window:event', listener);
    return () => ipcRenderer.removeListener('chat-window:event', listener);
  },
};

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('chatWindowApi', chatWindowApi);
} else {
  (window as unknown as { chatWindowApi: ChatWindowApi }).chatWindowApi = chatWindowApi;
}
