import { describe, expect, it } from 'vitest';
import {
  isAppNamed,
  namesAnApp,
  resolveAppWindows,
  windowsOfAppNamed,
} from '../../../src/services/desktopControl/appWindows.js';
import type { DesktopWindowInfo } from '../../../src/types/desktopControl.js';

let nextId = 1;
function win(appName: string, pid: number, extra: Partial<DesktopWindowInfo> = {}): DesktopWindowInfo {
  return {
    windowId: String(nextId++),
    pid,
    appName,
    appId: `com.example.${appName.replace(/\s+/g, '').toLowerCase()}`,
    title: '',
    bounds: { x: 0, y: 0, width: 400, height: 300 },
    displayId: '1',
    isFocused: false,
    isMinimized: false,
    ...extra,
  };
}

describe('isAppNamed', () => {
  it('matches the name or bundle id exactly, ignoring case and spaces around', () => {
    const notes = win('Notes', 10, { appId: 'com.apple.Notes' });
    expect(isAppNamed(notes, ' notes ')).toBe(true);
    expect(isAppNamed(notes, 'com.apple.notes')).toBe(true);
    expect(isAppNamed(notes, 'Note')).toBe(false);
    expect(isAppNamed(notes, '')).toBe(false);
  });
});

describe('windowsOfAppNamed', () => {
  it('prefers the exact name over an app whose name only contains it', () => {
    const sticky = win('Sticky Notes', 20);
    const notes = win('Notes', 10);
    const found = windowsOfAppNamed([sticky, notes], 'Notes');
    expect(found?.pid).toBe(10);
    expect(found?.windows).toEqual([notes]);
  });

  it('accepts a partial name only when one app has it', () => {
    const chrome = win('Google Chrome', 30);
    expect(windowsOfAppNamed([chrome, win('Notes', 10)], 'chrome')?.pid).toBe(30);
    expect(windowsOfAppNamed([win('Visual Studio Code', 40), win('Xcode', 41)], 'code')).toBeNull();
  });

  it('keeps every window of the chosen process, front to back', () => {
    const a = win('Notes', 10);
    const other = win('Mail', 11);
    const b = win('Notes', 10);
    expect(windowsOfAppNamed([a, other, b], 'Notes')?.windows).toEqual([a, b]);
  });

  it('picks the focused process when two copies of an app run', () => {
    const back = win('Notes', 10);
    const front = win('Notes', 12, { isFocused: true });
    expect(windowsOfAppNamed([back, front], 'Notes')?.pid).toBe(12);
  });

  it('finds nothing for an app that is not on screen or an empty name', () => {
    expect(windowsOfAppNamed([win('Mail', 11)], 'Notes')).toBeNull();
    expect(windowsOfAppNamed([win('Mail', 11)], '  ')).toBeNull();
  });
});

describe('resolveAppWindows', () => {
  const focused = win('Mail', 11, { isFocused: true });
  const notes = win('Notes', 10);

  it('never falls back to the focused app when the named one is missing', () => {
    expect(resolveAppWindows([focused], { appName: 'Notes' })).toBeNull();
    expect(resolveAppWindows([focused], { pid: 99 })).toBeNull();
    expect(resolveAppWindows([focused], { windowId: 'missing' })).toBeNull();
  });

  it('falls back to the focused app only when nothing is named', () => {
    expect(resolveAppWindows([notes, focused], {})?.pid).toBe(11);
    expect(resolveAppWindows([notes], {})?.pid).toBe(10);
    expect(resolveAppWindows([], {})).toBeNull();
  });

  it('refuses a process id that another app now holds', () => {
    const reused = win('Calculator', 10);
    expect(resolveAppWindows([reused], { pid: 10, appName: 'Notes' })).toBeNull();
    expect(resolveAppWindows([notes], { pid: 10, appName: 'Notes' })?.windows).toEqual([notes]);
  });

  it('refuses a window id that belongs to another app than the one named', () => {
    expect(resolveAppWindows([focused, notes], { windowId: focused.windowId, appName: 'Notes' })).toBeNull();
    expect(resolveAppWindows([focused, notes], { windowId: notes.windowId, appName: 'Notes' })?.pid).toBe(10);
  });
});

describe('namesAnApp', () => {
  it('is true for any window, process or non-blank name', () => {
    expect(namesAnApp({})).toBe(false);
    expect(namesAnApp({ appName: '  ' })).toBe(false);
    expect(namesAnApp({ appName: 'Notes' })).toBe(true);
    expect(namesAnApp({ pid: 0 })).toBe(true);
    expect(namesAnApp({ windowId: '5' })).toBe(true);
  });
});
