import { BrowserWindow, globalShortcut, screen, type WebContents } from 'electron';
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

/** Persisted Crew window state: last position and whether the user explicitly hid it. */
interface CrewWindowState {
  position: Point | null;
  userHidden: boolean;
}

function stateFilePath(): string {
  return join(getFlexCrewHome(), 'desktop', 'crew-window.json');
}

function readSavedState(): CrewWindowState {
  const state: CrewWindowState = { position: null, userHidden: false };
  try {
    const file = stateFilePath();
    if (!fs.existsSync(file)) return state;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { x?: unknown; y?: unknown; userHidden?: unknown };
    if (typeof raw.x === 'number' && typeof raw.y === 'number' && Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
      state.position = { x: raw.x, y: raw.y };
    }
    state.userHidden = raw.userHidden === true;
  } catch {
    /* ignore corrupt state cache */
  }
  return state;
}

function persistState(state: CrewWindowState): void {
  try {
    const file = stateFilePath();
    fs.mkdirSync(dirname(file), { recursive: true });
    const body: Record<string, unknown> = { userHidden: state.userHidden };
    if (state.position) {
      body.x = Math.round(state.position.x);
      body.y = Math.round(state.position.y);
    }
    fs.writeFileSync(file, JSON.stringify(body), 'utf8');
  } catch {
    /* non-fatal persistence error */
  }
}

/**
 * Floating, transparent, always-on-top Desktop Crew companion window (like ChatGPT Pets).
 *
 * Shares the main-process Presence Bus, persists position across restarts, snaps magnetically
 * to display edges, and binds a global OS toggle shortcut. Visibility the user chose (hide button,
 * shortcut, tray) is tracked separately from the `crewEnabled` preference, so saving unrelated
 * settings never re-shows a Crew the user hid.
 *
 * The window is sandboxed, cannot navigate or open windows, and its renderer is trusted only for
 * the Crew IPC allowlist (`CREW_ALLOWED_CHANNELS`).
 */
class CrewWindowManager {
  private win: BrowserWindow | null = null;
  private state: CrewWindowState | null = null;
  private registeredShortcut: string | null = null;
  private onDisplayChange: (() => void) | null = null;

  get isVisible(): boolean {
    return !!this.win && !this.win.isDestroyed() && this.win.isVisible();
  }

  /** The Crew renderer, for presence broadcasts. */
  get webContents(): WebContents | null {
    return this.win && !this.win.isDestroyed() ? this.win.webContents : null;
  }

  private savedState(): CrewWindowState {
    return (this.state ??= readSavedState());
  }

  private workAreas() {
    return screen.getAllDisplays().map((d) => d.workArea);
  }

  private resolvePosition(): Point {
    const areas = this.workAreas();
    const primary = screen.getPrimaryDisplay().workArea;
    const raw = this.savedState().position ?? defaultCrewPosition(primary, CREW_WINDOW_SIZE);
    return clampCrewPosition(raw, CREW_WINDOW_SIZE, areas);
  }

  private rememberPosition(pos: Point, persist: boolean): void {
    const state = this.savedState();
    state.position = pos;
    if (persist) persistState(state);
  }

  private setUserHidden(hidden: boolean): void {
    const state = this.savedState();
    if (state.userHidden === hidden) return;
    state.userHidden = hidden;
    persistState(state);
  }

  /** Register or update the global OS hotkey that toggles the floating Desktop Crew (only while enabled). */
  syncGlobalShortcut(): void {
    const prefs = desktopSettings.store.read().preferences;
    const accelerator = prefs.crewEnabled ? prefs.crewGlobalShortcut?.trim() ?? '' : '';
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

  /**
   * Show the Crew. `userInitiated` (button, shortcut, tray) clears an earlier explicit hide;
   * preference-driven shows never call this while the user has the Crew hidden.
   */
  show(options: { userInitiated?: boolean } = {}): void {
    if (options.userInitiated) this.setUserHidden(false);
    const alwaysOnTop = desktopSettings.store.read().preferences.crewAlwaysOnTop ?? true;

    if (this.win && !this.win.isDestroyed()) {
      this.win.setAlwaysOnTop(alwaysOnTop, 'floating');
      const clamped = this.resolvePosition();
      this.win.setPosition(clamped.x, clamped.y);
      this.win.showInactive();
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
        // CommonJS build of preload/crew.ts: sandboxed preloads cannot be ES modules.
        preload: join(__dirname, '../preload/crew.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
      },
    });

    this.win = win;
    trustApplicationContents(win.webContents, 'crew');
    // The Crew only ever shows its own bundled page.
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.on('will-redirect', (event) => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.setAlwaysOnTop(alwaysOnTop, 'floating');
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    // Start click-through on transparent margins; renderer flips interactive on character/dock hover.
    win.setIgnoreMouseEvents(true, { forward: true });

    win.on('show', () => voicePresenceBus.setCrewVisible(true));
    win.on('hide', () => voicePresenceBus.setCrewVisible(false));
    win.on('closed', () => {
      if (this.win === win) this.win = null;
      voicePresenceBus.setCrewVisible(false);
    });

    win.on('ready-to-show', () => {
      if (!win.isDestroyed()) win.showInactive();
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
        this.rememberPosition(clamped, true);
        this.win.setPosition(clamped.x, clamped.y);
      };
      screen.on('display-removed', this.onDisplayChange);
      screen.on('display-metrics-changed', this.onDisplayChange);
    }
  }

  /** Hide the Crew. `userInitiated` hides persist until the user shows it again. */
  hide(options: { userInitiated?: boolean } = {}): void {
    if (options.userInitiated) this.setUserHidden(true);
    if (this.win && !this.win.isDestroyed()) {
      const [x, y] = this.win.getPosition();
      this.rememberPosition({ x, y }, true);
      this.win.hide();
    }
  }

  /** User toggle (shortcut, tray, settings button). */
  toggle(): boolean {
    if (this.isVisible) {
      this.hide({ userInitiated: true });
      return false;
    }
    this.show({ userInitiated: true });
    return true;
  }

  /**
   * Apply saved preferences: disabled closes the Crew; enabled shows it only when the user has not
   * explicitly hidden it. Called at startup and after every preferences save.
   */
  syncWithPreferences(): void {
    const prefs = desktopSettings.store.read().preferences;
    this.syncGlobalShortcut();
    if (!prefs.crewEnabled) {
      this.closeWindow();
    } else if (this.win && !this.win.isDestroyed()) {
      this.win.setAlwaysOnTop(prefs.crewAlwaysOnTop ?? true, 'floating');
    } else if (!this.savedState().userHidden) {
      this.show();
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
    this.rememberPosition(clamped, false);
    this.win.setPosition(clamped.x, clamped.y);
  }

  /** Magnetically snap the Crew to the nearest screen edge after drag release and persist. */
  snapPosition(): void {
    if (!this.win || this.win.isDestroyed()) return;
    const [curX, curY] = this.win.getPosition();
    const snapped = snapCrewToEdges({ x: curX, y: curY }, CREW_WINDOW_SIZE, this.workAreas());
    this.rememberPosition(snapped, true);
    this.win.setPosition(snapped.x, snapped.y);
  }

  /** Close the window (keeping persisted position) without touching the global shortcut. */
  private closeWindow(): void {
    if (this.win && !this.win.isDestroyed()) {
      const [x, y] = this.win.getPosition();
      this.rememberPosition({ x, y }, true);
      this.win.close();
    }
    this.win = null;
    voicePresenceBus.setCrewVisible(false);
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
    this.closeWindow();
  }
}

export const crewWindowManager = new CrewWindowManager();
