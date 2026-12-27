import type { StepWrightStep } from '@flexcrew/core/types/datahub.js';
import type { DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';
import { validateBrowserUrl } from '@flexcrew/core/services/datahub/nativeTemplateExecutor.js';
import { consumeExpectedNativeInput } from './browserInput.js';
import { runBrowserDom } from './datahubDocument.js';
import type { BrowserSession } from './datahubBrowserSession.js';

interface BrowserEventHooks {
  isActive(): boolean;
  pick(x: number, y: number): Promise<void>;
  stopPicking(): Promise<void>;
  navigated(): void;
  pause(reason?: DataHubBrowserState['pauseReason']): void;
  /** The user pressed something in the page. True means the page must not receive it. */
  input(): boolean;
  /** Whether the user, not the agent, is acting on the page. */
  userActs(): boolean;
  load(url: string): Promise<void>;
  failure(error: unknown): void;
  drain(): Promise<void>;
  publish(): void;
  record(step: Omit<StepWrightStep, 'id'>): void;
}

/**
 * Register sandbox policy, native manual-takeover events, and recording/event polling.
 * The owning service remains responsible for the session lifetime and clearing its timer.
 */
export function registerBrowserSessionEvents(
  entry: BrowserSession,
  hooks: BrowserEventHooks
): void {
  const wc = entry.view.webContents;
  const partition = wc.session;
  wc.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  wc.session.setPermissionCheckHandler(() => false);
  // Session partitions outlive WebContents; remove this listener when its view dies.
  /** Cancel downloads because this browser does not expose file-writing actions. */
  const preventDownload = (event: Electron.Event) => event.preventDefault();
  partition.on('will-download', preventDownload);
  wc.once('destroyed', () => partition.removeListener('will-download', preventDownload));

  let suppressPickerRelease = false;
  wc.on('before-mouse-event', (event, mouse) => {
    if (entry.state.builder?.picking && mouse.type === 'mouseDown') {
      // Intercept before page listeners run; a selection must never follow a link or submit a form.
      event.preventDefault();
      suppressPickerRelease = true;
      const zoom = wc.getZoomFactor();
      void hooks.pick(mouse.x / zoom, mouse.y / zoom).catch(hooks.failure);
      return;
    }
    if (suppressPickerRelease && mouse.type === 'mouseUp') {
      event.preventDefault();
      suppressPickerRelease = false;
      return;
    }
    if (mouse.type === 'mouseDown' && !consumeExpectedNativeInput(entry, mouse) && hooks.input()) event.preventDefault();
  });
  wc.on('before-input-event', (event, input) => {
    if (entry.state.builder?.picking) {
      event.preventDefault();
      if (input.type === 'keyDown' && input.key === 'Escape')
        void hooks.stopPicking().catch(hooks.failure);
      return;
    }
    if (input.type === 'keyDown' && !consumeExpectedNativeInput(entry, input) && hooks.input()) event.preventDefault();
  });
  wc.on('will-navigate', (event, url) => {
    try {
      validateBrowserUrl(url);
    } catch {
      event.preventDefault();
      return;
    }
    // Page-initiated navigation (redirects, script, an agent click that navigates a
    // moment later) never pauses the agent. A human takeover is detected from real
    // mouse/keyboard input above, which already paused before any navigation it causes.
  });
  wc.on('will-redirect', (event, url) => {
    try {
      validateBrowserUrl(url);
    } catch {
      event.preventDefault();
    }
  });
  wc.on('will-frame-navigate', (event) => {
    try {
      validateBrowserUrl(event.url);
    } catch {
      if (event.url !== 'about:blank') event.preventDefault();
    }
  });
  wc.setWindowOpenHandler(({ url }) => {
    try {
      validateBrowserUrl(url);
      // Popups (e.g. Google's account switcher) open in this same view without pausing
      // the agent; a human click that opened one has already paused via input.
      void hooks.load(url).catch((error) => hooks.failure(error));
    } catch {
      /* denied */
    }
    return { action: 'deny' };
  });
  wc.on('did-start-navigation', (_event, _url, _inPlace, isMainFrame) => {
    if (isMainFrame) {
      hooks.navigated();
      void hooks.drain().catch(() => {});
    }
  });
  wc.on('did-finish-load', () => {
    void runBrowserDom(wc, 'record', {
      enabled: entry.state.recording,
    }).catch(() => {});
    hooks.publish();
  });
  wc.on('did-navigate', (_event, url) => {
    if (entry.state.recording && hooks.userActs())
      hooks.record({ action: 'navigate', value: url });
    hooks.publish();
  });
  wc.on('did-navigate-in-page', () => hooks.publish());
  wc.on('did-start-loading', () => hooks.publish());
  wc.on('did-stop-loading', () => hooks.publish());
  wc.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) hooks.failure(new Error(description));
  });
  wc.on('render-process-gone', () => {
    hooks.pause('error');
    hooks.failure(new Error('Browser renderer stopped. Reload or reopen the page.'));
  });
  entry.timer = setInterval(() => {
    if (entry.polling || !hooks.isActive() || wc.isDestroyed() || wc.isLoadingMainFrame()) return;
    entry.polling = true;
    void hooks
      .drain()
      .catch(() => {})
      .finally(() => {
        entry.polling = false;
      });
  }, 200);
}
