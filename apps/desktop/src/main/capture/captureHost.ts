/**
 * Wires screenshot capture to the desktop host: which chat is open, how a capture started from the
 * global shortcut reaches the composer, and the shortcut itself (from Settings).
 */
import { Notification } from 'electron';
import { getCurrentState } from '../agentHost.js';
import { desktopSettings } from '../settings/settingsService.js';
import { focusPrimaryWindow, sendToPrimaryWindow } from '../windowRegistry.js';
import { createScreenshotShortcut, type ScreenCaptureDeps } from './screenCapture.js';

export const SCREENSHOT_CAPTURED_CHANNEL = 'capture:attached';

export const screenCaptureDeps: ScreenCaptureDeps = {
  currentSession: () => getCurrentState()?.sessionName ?? null,
  deliver(attachments) {
    focusPrimaryWindow();
    sendToPrimaryWindow(SCREENSHOT_CAPTURED_CHANNEL, attachments);
  },
  notify(result) {
    // The shortcut can fire while the app is in the background, so say why nothing was attached.
    focusPrimaryWindow();
    sendToPrimaryWindow('capture:problem', result);
    if (!Notification.isSupported()) return;
    const body = result.status === 'permission-needed'
      ? 'Allow FlexCrew to record the screen in System Settings, then try again.'
      : result.status === 'failed' ? result.message : '';
    if (body) new Notification({ title: 'Screenshot not taken', body }).show();
  },
};

export const screenshotShortcut = createScreenshotShortcut(screenCaptureDeps);

/** Apply the shortcut from Settings (called at startup and after preferences are saved). */
export function syncScreenshotShortcut(): void {
  try {
    screenshotShortcut.sync(desktopSettings.store.read().preferences.screenshotShortcut);
  } catch (error) {
    console.error('The screenshot shortcut could not be set:', error);
  }
}
