import { describe, expect, it } from 'vitest';
import type { PilotPresence } from '@flexcrew/core/services/flexPilot/session/pilotPresence.js';
import { IDLE_TRAY_TOOLTIP, TRAY_TITLE_MAX, createTrayStatus, trayStatus } from './trayStatus.js';

const working: PilotPresence = { status: 'Flex Pilot: Working in Notes', activity: 'Working in Notes', waiting: false };
const waiting: PilotPresence = { status: 'Flex Pilot: Waiting for your answer', activity: 'Waiting for your answer', waiting: true };

function fakeTray() {
  const calls: string[] = [];
  return { calls, tray: { setTitle: (title: string) => calls.push(`title:${title}`), setToolTip: (tip: string) => calls.push(`tip:${tip}`) } };
}

describe('the menu-bar status of Flex Pilot', () => {
  it('says nothing beside the icon when no task runs', () => {
    expect(trayStatus(null)).toEqual({ title: '', tooltip: IDLE_TRAY_TOOLTIP });
  });

  it('shows what the running task does, and how to get back to it', () => {
    expect(trayStatus(working)).toEqual({ title: 'Working in Notes', tooltip: 'Flex Pilot: Working in Notes. Click to open Flex Pilot.' });
    expect(trayStatus(waiting).title).toBe('Waiting for your answer');
  });

  it('keeps the text beside the icon short', () => {
    const long = { ...working, activity: `Working in ${'Very Long App Name '.repeat(4)}` };
    const { title } = trayStatus(long);
    expect(Array.from(title)).toHaveLength(TRAY_TITLE_MAX);
    expect(title.endsWith('…')).toBe(true);
  });

  it('changes the tray only when the status changes, and the text only on macOS', () => {
    const mac = fakeTray();
    const showMac = createTrayStatus(mac.tray, 'darwin');
    showMac(null);
    showMac(working);
    showMac(working);
    showMac(null);
    expect(mac.calls).toEqual([
      'title:',
      `tip:${IDLE_TRAY_TOOLTIP}`,
      'title:Working in Notes',
      'tip:Flex Pilot: Working in Notes. Click to open Flex Pilot.',
      'title:',
      `tip:${IDLE_TRAY_TOOLTIP}`,
    ]);

    const win = fakeTray();
    const showWin = createTrayStatus(win.tray, 'win32');
    showWin(working);
    expect(win.calls).toEqual(['tip:Flex Pilot: Working in Notes. Click to open Flex Pilot.']);
  });
});
