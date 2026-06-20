import { BrowserWindow, screen } from 'electron';

export class DesktopControlHud {
  private win: BrowserWindow | null = null;
  private onPause: () => void;
  private onResume: () => void;
  private onStop: () => void;

  constructor(callbacks: { onPause: () => void; onResume: () => void; onStop: () => void }) {
    this.onPause = callbacks.onPause;
    this.onResume = callbacks.onResume;
    this.onStop = callbacks.onStop;
  }

  show(appName: string, paused: boolean): void {
    const display = screen.getPrimaryDisplay();
    const width = 420;
    const height = 44;
    const x = Math.round(display.workArea.x + (display.workArea.width - width) / 2);
    const y = display.workArea.y + 10;

    if (!this.win || this.win.isDestroyed()) {
      this.win = new BrowserWindow({
        width,
        height,
        x,
        y,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        focusable: false,
        resizable: false,
        hasShadow: false,
        title: 'FlexCrew Desktop HUD',
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      this.win.setContentProtection(true);
      this.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
      this.win.setIgnoreMouseEvents(false);
      // Intercept HUD action links inside the sandboxed data-URL window without preload/IPC.
      this.win.webContents.on('will-navigate', (event, url) => {
        if (!url.startsWith('flexcrew-hud://')) return;
        event.preventDefault();
        if (url === 'flexcrew-hud://pause') this.triggerPause();
        else if (url === 'flexcrew-hud://resume') this.triggerResume();
        else if (url === 'flexcrew-hud://stop') this.triggerStop();
      });
    }

    const label = paused ? 'Paused' : `Controlling ${appName}`;
    const hotkey = process.platform === 'win32' ? 'Ctrl+Alt+Shift+Esc' : 'Cmd+Shift+Esc';
    const toggleHref = paused ? 'flexcrew-hud://resume' : 'flexcrew-hud://pause';
    const toggleText = paused ? 'Resume' : 'Pause';
    const btnStyle = 'text-decoration:none;color:#f4f4f5;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.16);border-radius:999px;padding:3px 9px;font-size:11px;font-weight:500;cursor:pointer;';
    const stopStyle = 'text-decoration:none;color:#fecaca;background:rgba(239,68,68,0.22);border:1px solid rgba(239,68,68,0.4);border-radius:999px;padding:3px 9px;font-size:11px;font-weight:600;cursor:pointer;';
    const html = `<!doctype html><html><body style="margin:0;background:transparent;font-family:-apple-system,BlinkMacSystemFont,sans-serif;user-select:none;">
      <div style="display:flex;align-items:center;justify-content:space-between;height:36px;padding:0 10px 0 12px;border-radius:999px;background:rgba(18,18,24,0.92);color:#f4f4f5;border:1px solid rgba(255,255,255,0.16);font-size:12px;gap:8px;">
        <span style="display:flex;align-items:center;gap:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;">
          <span style="width:8px;height:8px;border-radius:50%;flex-shrink:0;background:${paused ? '#f59e0b' : '#22c55e'};display:inline-block;"></span>
          <strong style="overflow:hidden;text-overflow:ellipsis;">${label.replace(/[<>&]/g, '')}</strong>
        </span>
        <span style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <span style="opacity:0.55;font-size:10px;">${hotkey}</span>
          <a href="${toggleHref}" style="${btnStyle}">${toggleText}</a>
          <a href="flexcrew-hud://stop" style="${stopStyle}">Stop</a>
        </span>
      </div></body></html>`;
    void this.win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    this.win.showInactive();
  }

  hide(): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.hide();
    }
  }

  dispose(): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.close();
    }
    this.win = null;
  }

  triggerPause(): void {
    this.onPause();
  }

  triggerResume(): void {
    this.onResume();
  }

  triggerStop(): void {
    this.onStop();
  }
}
