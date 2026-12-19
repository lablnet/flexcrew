import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ desktopCapturer: {}, session: {}, systemPreferences: {}, webContents: {} }));
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: false } }));
const { scopePermissionAllowed } = await import('./voicePermissions.js');

describe('which FlexCrew windows may use devices', () => {
  it('the Flex Pilot bar and the Crew may use the microphone, nothing else', () => {
    for (const scope of ['flex-pilot-bar', 'crew'] as const) {
      expect(scopePermissionAllowed(scope, 'media', true, ['audio'])).toBe(true);
      expect(scopePermissionAllowed(scope, 'media', true)).toBe(true);
      expect(scopePermissionAllowed(scope, 'audioCapture', true)).toBe(true);
      expect(scopePermissionAllowed(scope, 'media', true, ['audio', 'video'])).toBe(false);
      for (const permission of ['display-capture', 'notifications', 'clipboard-sanitized-write', 'geolocation']) expect(scopePermissionAllowed(scope, permission, true)).toBe(false);
      expect(scopePermissionAllowed(scope, 'media', false, ['audio'])).toBe(false);
    }
  });

  it('the app window keeps its list; other windows and unknown pages get nothing', () => {
    expect(scopePermissionAllowed('application', 'display-capture', true)).toBe(true);
    expect(scopePermissionAllowed('application', 'geolocation', true)).toBe(false);
    for (const scope of ['chat-window', 'capture', null] as const) expect(scopePermissionAllowed(scope, 'media', true, ['audio'])).toBe(false);
  });
});
