import { BrowserWindow, screen } from 'electron';

const STOP_URL = 'flexcrew-recording://stop';

/**
 * The pill shown for as long as a skill recording may take screenshots. It is always on top, on
 * every workspace, hidden from the recording itself, and its Stop link ends the recording. Built
 * like the Desktop Control HUD: a sandboxed data-URL page with no preload and no IPC.
 */
export class RecordingIndicator {
  private win: BrowserWindow | null = null;

  show(onStop: () => void): void {
    this.hide();
    const display = screen.getPrimaryDisplay();
    const width = 330;
    const win = new BrowserWindow({
      width,
      height: 44,
      x: Math.round(display.workArea.x + (display.workArea.width - width) / 2),
      y: display.workArea.y + 10,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      hasShadow: false,
      title: 'FlexCrew skill recording',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    this.win = win;
    win.setContentProtection(true);
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, url) => {
      event.preventDefault();
      if (url === STOP_URL) onStop();
    });
    const html = `<!doctype html><html><body style="margin:0;background:transparent;font-family:-apple-system,BlinkMacSystemFont,sans-serif;user-select:none;">
      <div style="display:flex;align-items:center;justify-content:space-between;height:36px;padding:0 10px 0 12px;border-radius:999px;background:rgba(18,18,24,0.94);color:#f4f4f5;border:1px solid rgba(255,255,255,0.16);font-size:12px;gap:8px;">
        <span style="display:flex;align-items:center;gap:8px;"><span style="width:9px;height:9px;border-radius:50%;background:#ef4444;display:inline-block;"></span><strong>Recording a skill</strong><span style="opacity:.6">screen and what you say</span></span>
        <a href="${STOP_URL}" style="text-decoration:none;color:#fecaca;background:rgba(239,68,68,0.22);border:1px solid rgba(239,68,68,0.4);border-radius:999px;padding:3px 10px;font-size:11px;font-weight:600;">Done</a>
      </div></body></html>`;
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    win.showInactive();
  }

  hide(): void {
    if (this.win && !this.win.isDestroyed()) this.win.close();
    this.win = null;
  }
}
