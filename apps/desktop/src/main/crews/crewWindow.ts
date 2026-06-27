import { BrowserWindow, globalShortcut, screen } from 'electron';
import * as fs from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { is } from '@electron-toolkit/utils';
import { getFlexCrewHome } from '@flexcrew/core';
import { trustApplicationContents } from '../ipcSecurity.js';
import { desktopSettings } from '../settings/settingsService.js';
import { voicePresenceBus } from '../voice/presenceBus.js';
import { clampCrewPosition, defaultCrewPosition, snapCrewToEdges, type Point } from './crewBounds.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CREW_WINDOW_SIZE = { width: 280, height: 340 };

function stateFilePath(): string {
  return join(getFlexCrewHome(), 'desktop', 'crew-window.json');
}

function readSavedPosition(): Point | null {
  try {
    const file = stateFilePath();
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { x?: unknown; y?: unknown };
    if (typeof raw.x === 'number' && typeof raw.y === 'number' && Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
      return { x: raw.x, y: raw.y };
    }
  } catch {
    /* ignore corrupt position cache */
  }
  return null;
}

function persistPosition(pos: Point): void {
  try {
    const file = stateFilePath();
    fs.mkdirSync(dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) }), 'utf8');
  } catch {
    /* non-fatal persistence error */
  }
}

/**
 * Floating, transparent, always-on-top Desktop Crew companion window (like ChatGPT Pets).
 * Shares the main-process Presence Bus, persists position across restarts, snaps magnetically
 * to display edges, and binds a global OS toggle shortcut.
 */
class CrewWindowManager {
  private win: BrowserWindow | null = null;
  private savedPosition: Point | null = null;
  private registeredShortcut: string | null = null;
  private onDisplayChange: (() => void) | null = null;

  get isVisible(): boolean {
    return !!this.win && !this.win.isDestroyed() && this.win.isVisible();
  }

  private workAreas() {
    return screen.getAllDisplays().map((d) => d.workArea);
  }

  private resolvePosition(): Point {
    if (!this.savedPosition) {
      this.savedPosition = readSavedPosition();
    }
    const areas = this.workAreas();
    const primary = screen.getPrimaryDisplay().workArea;
    const raw = this.savedPosition ?? defaultCrewPosition(primary, CREW_WINDOW_SIZE);
    return clampCrewPosition(raw, CREW_WINDOW_SIZE, areas);
  }

  /** Register or update the global OS hotkey that toggles the floating Desktop Crew. */
  syncGlobalShortcut(): void {
    const accelerator = desktopSettings.snapshot().preferences.crewGlobalShortcut?.trim() ?? '';
    if (this.registeredShortcut && this.registeredShortcut !== accelerator) {
      try {
        globalShortcut.unregister(this.registeredShortcut);
      } catch {
        /* ignore */
      }
      this.registeredShortcut = null;
    }
    if (!accelerator || this.registeredShortcut === accelerator) return;
    try {
      const ok = globalShortcut.register(accelerator, () => {
        this.toggle();
      });
      if (ok) this.registeredShortcut = accelerator;
    } catch {
      /* Invalid or conflicting accelerator; skip silently without crashing app. */
    }
  }

  show(): void {
    const prefs = desktopSettings.snapshot().preferences;
    const alwaysOnTop = prefs.crewAlwaysOnTop ?? true;

    if (this.win && !this.win.isDestroyed()) {
      this.win.setAlwaysOnTop(alwaysOnTop, 'floating');
      const clamped = this.resolvePosition();
      this.win.setPosition(clamped.x, clamped.y);
      this.win.showInactive();
      this.win.webContents.send('voice:presence-update', voicePresenceBus.snapshot());
      return;
    }

    const pos = this.resolvePosition();
    const win = new BrowserWindow({
      width: CREW_WINDOW_SIZE.width,
      height: CREW_WINDOW_SIZE.height,
      x: pos.x,
      y: pos.y,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      alwaysOnTop,
      skipTaskbar: true,
      resizable: false,
      hasShadow: false,
      show: false,
      title: 'FlexCrew Crew Companion',
      webPreferences: {
        preload: join(__dirname, '../preload/crew.mjs'),
        sandbox: false,
        contextIsolation: true,
      },
    });

    this.win = win;
    trustApplicationContents(win.webContents);
    win.setAlwaysOnTop(alwaysOnTop, 'floating');
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    // Start click-through on transparent margins; renderer flips interactive on character/dock hover.
    win.setIgnoreMouseEvents(true, { forward: true });

    win.on('closed', () => {
      if (this.win === win) this.win = null;
    });

    win.on('ready-to-show', () => {
      if (!win.isDestroyed()) {
        win.showInactive();
        win.webContents.send('voice:presence-update', voicePresenceBus.snapshot());
      }
    });

    if (is.dev && process.env.ELECTRON_RENDERER_URL) {
      const base = process.env.ELECTRON_RENDERER_URL.replace(/\/$/, '');
      void win.loadURL(`${base}/crew.html`);
    } else {
      void win.loadFile(join(__dirname, '../renderer/crew.html'));
    }

    if (!this.onDisplayChange) {
      this.onDisplayChange = () => {
        if (!this.win || this.win.isDestroyed()) return;
        const [x, y] = this.win.getPosition();
        const clamped = clampCrewPosition({ x, y }, CREW_WINDOW_SIZE, this.workAreas());
        this.savedPosition = clamped;
        persistPosition(clamped);
        this.win.setPosition(clamped.x, clamped.y);
      };
      screen.on('display-removed', this.onDisplayChange);
      screen.on('display-metrics-changed', this.onDisplayChange);
    }
  }

  hide(): void {
    if (this.win && !this.win.isDestroyed()) {
      const [x, y] = this.win.getPosition();
      this.savedPosition = { x, y };
      persistPosition(this.savedPosition);
      this.win.hide();
    }
  }

  toggle(): boolean {
    if (this.isVisible) {
      this.hide();
      return false;
    }
    this.show();
    return true;
  }

  syncWithPreferences(): void {
    const prefs = desktopSettings.snapshot().preferences;
    this.syncGlobalShortcut();
    if (prefs.crewEnabled) {
      this.show();
    } else if (this.win && !this.win.isDestroyed()) {
      this.win.setAlwaysOnTop(prefs.crewAlwaysOnTop ?? true, 'floating');
    }
    voicePresenceBus.notifySettingsChanged();
  }

  setInteractive(interactive: boolean): void {
    if (!this.win || this.win.isDestroyed()) return;
    if (interactive) {
      this.win.setIgnoreMouseEvents(false);
    } else {
      this.win.setIgnoreMouseEvents(true, { forward: true });
    }
  }

  moveBy(dx: number, dy: number): void {
    if (!this.win || this.win.isDestroyed()) return;
    const [curX, curY] = this.win.getPosition();
    const clamped = clampCrewPosition(
      { x: curX + dx, y: curY + dy },
      CREW_WINDOW_SIZE,
      this.workAreas()
    );
    this.savedPosition = clamped;
    this.win.setPosition(clamped.x, clamped.y);
  }

  /** Magnetically snap the Crew to the nearest screen edge after drag release and persist. */
  snapPosition(): void {
    if (!this.win || this.win.isDestroyed()) return;
    const [curX, curY] = this.win.getPosition();
    const snapped = snapCrewToEdges({ x: curX, y: curY }, CREW_WINDOW_SIZE, this.workAreas());
    this.savedPosition = snapped;
    persistPosition(snapped);
    this.win.setPosition(snapped.x, snapped.y);
  }

  dispose(): void {
    if (this.registeredShortcut) {
      try {
        globalShortcut.unregister(this.registeredShortcut);
      } catch {
        /* ignore */
      }
      this.registeredShortcut = null;
    }
    if (this.onDisplayChange) {
      screen.removeListener('display-removed', this.onDisplayChange);
      screen.removeListener('display-metrics-changed', this.onDisplayChange);
      this.onDisplayChange = null;
    }
    if (this.win && !this.win.isDestroyed()) {
      const [x, y] = this.win.getPosition();
      persistPosition({ x, y });
      this.win.close();
    }
    this.win = null;
  }
}

export const crewWindowManager = new CrewWindowManager();
