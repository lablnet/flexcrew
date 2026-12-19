import { describe, expect, it } from 'vitest';
import { createFlexPilotSummon, readSummon, summonTarget } from './flexPilotSummon.js';

describe('opening Flex Pilot from another app', () => {
  it('aims at the app that was in front, never at FlexCrew', () => {
    expect(summonTarget('Mail', ['FlexCrew', 'Electron'])).toBe('Mail');
    expect(summonTarget('flexcrew', ['FlexCrew', 'Electron'])).toBeNull();
    expect(summonTarget(null, ['FlexCrew'])).toBeNull();
    expect(summonTarget('  ', ['FlexCrew'])).toBeNull();
    expect(summonTarget('x'.repeat(201), ['FlexCrew'])).toBeNull();
  });

  it('reads the app before the bar opens; an app that cannot be read means the whole screen', async () => {
    expect(await readSummon({ focusedApp: async () => 'Notes', ownNames: [] }, false)).toEqual({ app: 'Notes', listen: false });
    expect(await readSummon({ focusedApp: () => Promise.reject(new Error('no helper')), ownNames: [] }, true)).toEqual({ app: null, listen: true });
  });

  it('the shortcut opens the bar listening, and ignores presses while one is handled', async () => {
    const opened: unknown[] = [];
    let release!: (app: string) => void;
    const summon = createFlexPilotSummon({
      focusedApp: () => new Promise((resolve) => (release = resolve)),
      ownNames: ['FlexCrew'],
      open: (payload) => void opened.push(payload),
    });
    const first = summon();
    await summon();
    release('Notes');
    await first;
    expect(opened).toEqual([{ app: 'Notes', listen: true }]);
  });
});
