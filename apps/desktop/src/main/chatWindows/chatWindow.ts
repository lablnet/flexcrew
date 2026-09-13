import { BrowserWindow, type WebContents } from 'electron';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { is } from '@electron-toolkit/utils';
import { trustApplicationContents } from '../ipcSecurity.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Windows that each show one chat. A window is bound to its chat here, in the main process: the
 * page never says which chat it means (`chatOf` answers from the sender), so a chat window can only
 * ever read, write to and stop its own chat. The window is sandboxed, shows only its bundled page
 * and is trusted for the `chat-window` IPC allowlist only (`CHAT_WINDOW_ALLOWED_CHANNELS`).
 */
class ChatWindows {
  private readonly byChat = new Map<string, BrowserWindow>();
  private readonly chatByContents = new Map<number, string>();

  has(chat: string): boolean {
    return this.byChat.has(chat);
  }

  /** The chat a renderer is bound to, or undefined for any other sender. */
  chatOf(contents: WebContents | null | undefined): string | undefined {
    return contents ? this.chatByContents.get(contents.id) : undefined;
  }

  /** Show the window of `chat`, creating it when there is none. `onClosed` runs once when it is closed. */
  open(chat: string, title: string, onClosed: () => void): BrowserWindow {
    const existing = this.byChat.get(chat);
    if (existing && !existing.isDestroyed()) {
      this.focus(chat);
      return existing;
    }
    const win = new BrowserWindow({
      width: 540,
      height: 780,
      minWidth: 360,
      minHeight: 420,
      show: false,
      autoHideMenuBar: true,
      title,
      backgroundColor: '#0c0c0f',
      webPreferences: {
        // CommonJS build of preload/chatWindow.ts: sandboxed preloads cannot be ES modules.
        preload: join(__dirname, '../preload/chatWindow.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
      },
    });
    const id = win.webContents.id;
    this.byChat.set(chat, win);
    this.chatByContents.set(id, chat);
    trustApplicationContents(win.webContents, 'chat-window');
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.on('will-redirect', event => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.on('ready-to-show', () => { if (!win.isDestroyed()) win.show(); });
    win.once('closed', () => {
      if (this.byChat.get(chat) === win) this.byChat.delete(chat);
      this.chatByContents.delete(id);
      onClosed();
    });
    if (is.dev && process.env.ELECTRON_RENDERER_URL) {
      void win.loadURL(`${process.env.ELECTRON_RENDERER_URL.replace(/\/$/, '')}/chatWindow.html`);
    } else {
      void win.loadFile(join(__dirname, '../renderer/chatWindow.html'));
    }
    return win;
  }

  focus(chat: string): void {
    const win = this.byChat.get(chat);
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }

  /** Send an event to the window of `chat` (nothing when it has none). */
  send(chat: string, channel: string, payload: unknown): void {
    const win = this.byChat.get(chat);
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send('chat-window:event', { channel, payload });
  }

  setTitle(chat: string, title: string): void {
    const win = this.byChat.get(chat);
    if (win && !win.isDestroyed()) win.setTitle(title);
  }

  close(chat: string): void {
    const win = this.byChat.get(chat);
    if (win && !win.isDestroyed()) win.close();
  }
}

export const chatWindows = new ChatWindows();
