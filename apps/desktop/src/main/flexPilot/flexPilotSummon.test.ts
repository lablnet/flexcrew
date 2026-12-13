import { describe, expect, it } from 'vitest';
import { createFlexPilotSummon, summonTarget } from './flexPilotSummon.js';

describe('the Flex Pilot shortcut', () => {
  it('aims at the app that was in front, never at FlexCrew', () => {
    expect(summonTarget('Mail', ['FlexCrew', 'Electron'])).toBe('Mail');
    expect(summonTarget('flexcrew', ['FlexCrew', 'Electron'])).toBeNull();
    expect(summonTarget(null, ['FlexCrew'])).toBeNull();
    expect(summonTarget('  ', ['FlexCrew'])).toBeNull();
    expect(summonTarget('x'.repeat(201), ['FlexCrew'])).toBeNull();
  });

  it('reads the app before bringing FlexCrew forward, then asks the window to listen', async () => {
    const steps: string[] = [];
    const summon = createFlexPilotSummon({
      focusedApp: async () => (steps.push('read'), 'Notes'),
      ownNames: ['FlexCrew'],
      showWindow: () => void steps.push('show'),
      send: (payload) => void steps.push(`send ${JSON.stringify(payload)}`),
    });
    await summon();
    expect(steps).toEqual(['read', 'show', 'send {"app":"Notes","listen":true}']);
  });

  it('still opens when the app cannot be read, and ignores presses while busy', async () => {
    const sent: unknown[] = [];
    let release!: () => void;
    const summon = createFlexPilotSummon({
      focusedApp: () => new Promise((_, reject) => (release = () => reject(new Error('no helper')))),
      ownNames: [],
      showWindow: () => undefined,
      send: (payload) => void sent.push(payload),
    });
    const first = summon();
    await summon();
    release();
    await first;
    expect(sent).toEqual([{ app: null, listen: true }]);
  });
});
