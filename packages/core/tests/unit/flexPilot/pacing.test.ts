import { describe, expect, it } from 'vitest';
import { DEFAULT_PILOT_PACE, isPilotPace, pacePauseMs, PILOT_PACES } from '../../../src/services/flexPilot/index.js';

describe('Flex Pilot pacing', () => {
  it('knows the three paces, Balanced by default, slowest first', () => {
    expect(PILOT_PACES).toEqual(['deliberate', 'balanced', 'fast']);
    expect(DEFAULT_PILOT_PACE).toBe('balanced');
    const pauses = PILOT_PACES.map(pacePauseMs);
    expect([...pauses].sort((a, b) => b - a)).toEqual(pauses);
    expect(pacePauseMs('fast')).toBe(0);
  });

  it('accepts only a known pace', () => {
    for (const bad of ['Fast', '', null, 3, 'turbo']) expect(isPilotPace(bad)).toBe(false);
    expect(isPilotPace('deliberate')).toBe(true);
  });
});
