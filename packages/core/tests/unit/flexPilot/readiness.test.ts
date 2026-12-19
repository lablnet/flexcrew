import { describe, expect, it } from 'vitest';
import { pilotReadiness, type PilotReadinessInput } from '../../../src/services/flexPilot/index.js';

const ready: PilotReadinessInput = {
  platform: 'darwin',
  privateMode: false,
  helper: true,
  permissions: { screenRecording: 'granted', accessibility: 'granted' },
  model: { name: 'openai:gpt-5', vision: true },
};

describe('Flex Pilot readiness', () => {
  it('is ready with the helper, both permissions and a model that can see', () => {
    const result = pilotReadiness(ready);
    expect(result.ready).toBe(true);
    expect(result.items.map((i) => i.label)).toEqual(['Desktop control is installed', 'Screen Recording is allowed', 'Accessibility is allowed', 'Plans with openai:gpt-5']);
  });

  it('says what is missing and where to fix it', () => {
    const result = pilotReadiness({ ...ready, permissions: { screenRecording: 'denied', accessibility: 'not_determined' }, model: { name: 'ollama:llama3', vision: false } });
    expect(result.ready).toBe(false);
    expect(result.items.filter((i) => !i.ok).map((i) => [i.id, i.fix])).toEqual([
      ['screen', 'Allow FlexCrew in System Settings › Privacy & Security › Screen Recording, then quit and reopen FlexCrew.'],
      ['accessibility', 'Allow FlexCrew in System Settings › Privacy & Security › Accessibility, then check again.'],
      ['model', expect.stringContaining('can see images')],
    ]);
  });

  it('does not ask for permissions without the helper, and is off in private mode', () => {
    const result = pilotReadiness({ ...ready, helper: false, permissions: null, privateMode: true, model: null });
    expect(result.items.map((i) => i.id)).toEqual(['private', 'helper', 'model']);
    expect(result.ready).toBe(false);
  });

  it('counts a permission the OS does not have as fine, and gives no macOS path elsewhere', () => {
    const result = pilotReadiness({ ...ready, platform: 'linux', permissions: { screenRecording: 'unsupported', accessibility: 'denied' } });
    expect(result.items.find((i) => i.id === 'screen')?.ok).toBe(true);
    expect(result.items.find((i) => i.id === 'accessibility')?.fix).toBe('Allow FlexCrew, then check again.');
  });
});
