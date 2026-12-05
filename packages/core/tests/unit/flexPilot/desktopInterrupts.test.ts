import { describe, expect, it } from 'vitest';
import { pilotInterruptReason } from '../../../src/services/flexPilot/desktop/desktopInterrupts.js';

describe('desktop interrupts of a Flex Pilot run', () => {
  it('ends the run for every pause of its own control, with a reason in plain words', () => {
    const owner = 'flex-pilot:1';
    expect(pilotInterruptReason({ paused: true, pauseReason: 'emergency_stop', sessionName: owner }, owner)).toBe('Flex Pilot stopped with the emergency stop shortcut');
    expect(pilotInterruptReason({ paused: true, pauseReason: 'manual', sessionName: owner }, owner)).toMatch(/took over/);
    expect(pilotInterruptReason({ paused: true, pauseReason: 'secure_field', sessionName: owner }, owner)).toMatch(/password field/);
    expect(pilotInterruptReason({ paused: true, sessionName: owner }, owner)).toMatch(/took over/);
  });

  it("leaves the run alone when it is not paused or the pause is another owner's", () => {
    expect(pilotInterruptReason({ paused: false, sessionName: 'flex-pilot:1' }, 'flex-pilot:1')).toBeNull();
    expect(pilotInterruptReason({ paused: true, pauseReason: 'manual', sessionName: 'chat-a' }, 'flex-pilot:1')).toBeNull();
    expect(pilotInterruptReason({ paused: true, pauseReason: 'manual' }, 'flex-pilot:1')).toBeNull();
  });
});
