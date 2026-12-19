import { describe, expect, it } from 'vitest';
import { pilotReadiness } from '../../../src/services/flexPilot/session/readiness.js';
import { fixTargetOf, isFixTarget, MAC_PRIVACY_PAGES, welcomeView } from '../../../src/services/flexPilot/session/welcome.js';

const ready = pilotReadiness({ platform: 'darwin', privateMode: false, helper: true, permissions: { screenRecording: 'granted', accessibility: 'granted' }, model: { name: 'openai:gpt-5', vision: true } });
const missing = pilotReadiness({ platform: 'darwin', privateMode: false, helper: true, permissions: { screenRecording: 'denied', accessibility: 'denied' }, model: null });

describe('the first-run introduction', () => {
  it('names where screenshots and the task go before anything is sent', () => {
    expect(ready.recipient).toBe('openai:gpt-5');
    const view = welcomeView(ready, 'darwin', true);
    expect(view.destination).toContain('sent to openai:gpt-5');
    expect(view.destination).toContain('Your recent tasks go with each task too');
    expect(view.destination).toContain('Nothing is sent until you start a task.');
    expect(view.missing).toEqual([]);
    expect(view.canPractice).toBe(true);
    expect(welcomeView(ready, 'darwin', false).destination).not.toContain('recent tasks');
  });

  it('lists what is missing with the place to fix it', () => {
    const view = welcomeView(missing, 'darwin', false);
    expect(view.missing.map((m) => [m.id, m.target])).toEqual([['screen', 'screen-recording'], ['accessibility', 'accessibility'], ['model', 'flex-pilot-settings']]);
    expect(view.missing[0]!.fix).toMatch(/quit and reopen FlexCrew/);
    expect(view.canPractice).toBe(false);
  });

  it('opens only known places, and no OS settings page off macOS', () => {
    expect(fixTargetOf({ id: 'screen', ok: false, label: '' }, 'win32')).toBeNull();
    expect(fixTargetOf({ id: 'helper', ok: false, label: '' }, 'darwin')).toBeNull();
    expect(fixTargetOf({ id: 'screen', ok: true, label: '' }, 'darwin')).toBeNull();
    expect(isFixTarget('screen-recording')).toBe(true);
    expect(isFixTarget('x-apple.systempreferences:anything')).toBe(false);
    expect(Object.values(MAC_PRIVACY_PAGES).every((url) => url.startsWith('x-apple.systempreferences:com.apple.preference.security?Privacy_'))).toBe(true);
  });
});
