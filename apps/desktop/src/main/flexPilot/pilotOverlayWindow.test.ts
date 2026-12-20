import { describe, expect, it, vi } from 'vitest';

/** A stand-in window: records what the overlay does with it. */
class FakeWindow {
  static made: FakeWindow[] = [];
  visible = false;
  destroyed = false;
  webContents = {
    executeJavaScript: async () => undefined,
    setWindowOpenHandler: () => undefined,
    on: () => undefined,
  };
  constructor() {
    FakeWindow.made.push(this);
  }
  loadURL = async () => undefined;
  setIgnoreMouseEvents = () => undefined;
  setContentProtection = () => undefined;
  setVisibleOnAllWorkspaces = () => undefined;
  setAlwaysOnTop = () => undefined;
  setBounds = () => undefined;
  isDestroyed = () => this.destroyed;
  isVisible = () => this.visible;
  showInactive = () => void (this.visible = true);
  hide = () => void (this.visible = false);
  destroy = () => void (this.destroyed = true);
  on = () => this;
  once = () => this;
}

vi.mock('electron', () => ({
  BrowserWindow: FakeWindow,
  globalShortcut: { register: () => true, unregister: () => undefined },
  screen: {
    getAllDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 1000, height: 800 } }],
    getCursorScreenPoint: () => ({ x: 0, y: 0 }),
  },
}));

const { PilotOverlayWindow, DISMISS_KEY } = await import('./pilotOverlayWindow.js');

function shortcuts() {
  const held = new Map<string, () => void>();
  return {
    held,
    port: {
      register: (key: string, onPress: () => void) => (held.set(key, onPress), true),
      unregister: (key: string) => void held.delete(key),
    },
  };
}

const box = { id: 'a', color: '#ff9500', kind: 'box', at: { x: 10, y: 10 }, w: 50, h: 50 } as never;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the Flex Pilot overlay', () => {
  it('holds Esc only while something is drawn, and Esc clears the drawings', async () => {
    const keys = shortcuts();
    const overlay = new PilotOverlayWindow(keys.port);
    expect(keys.held.size).toBe(0);
    overlay.show([box]);
    await settle();
    expect([...keys.held.keys()]).toEqual([DISMISS_KEY]);
    keys.held.get(DISMISS_KEY)!();
    expect(keys.held.size).toBe(0);
    expect(FakeWindow.made.every((w) => !w.visible)).toBe(true);
    overlay.dispose();
  });

  it('gives Esc back when the drawings are cleared or the overlay goes', async () => {
    const keys = shortcuts();
    const overlay = new PilotOverlayWindow(keys.port);
    overlay.show([box]);
    await settle();
    overlay.clear(0);
    expect(keys.held.size).toBe(0);
    overlay.show([box]);
    await settle();
    overlay.show([]);
    expect(keys.held.size).toBe(0);
    overlay.show([box]);
    await settle();
    overlay.dispose();
    expect(keys.held.size).toBe(0);
  });
});
