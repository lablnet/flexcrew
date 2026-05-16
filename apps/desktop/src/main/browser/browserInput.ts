import { createBrowserInputDriver } from './browserInputDriver.js';
import { executeBrowserKeyboard } from './browserKeyboard.js';
import type { BrowserCommand, DataHubScreenshot } from '@flexcrew/core/types/datahubBrowser.js';
import type { BrowserSession } from './datahubBrowserSession.js';
import { runBrowserDom } from './datahubDocument.js';

/** Document and viewport identity used to reject coordinates from obsolete screenshots. */
export interface BrowserInputContext {
  url: string;
  documentId: number;
  width: number;
  height: number;
  scrollX: number;
  scrollY: number;
}
export interface BrowserInputCapture {
  image: DataHubScreenshot;
  context: BrowserInputContext;
  capturedAt: number;
}

/** Match only an outstanding agent event; unrelated native input still pauses immediately. */
export function consumeExpectedNativeInput(
  entry: BrowserSession,
  input: { type: string; x?: number; y?: number; key?: string }
): boolean {
  const expected = entry.expectedInput;
  if (!expected || expected.expires < Date.now() || expected.type !== input.type) return false;
  if (expected.key !== undefined && expected.key !== input.key) return false;
  // Electron reports widget coordinates, while DOM/CDP targets use CSS pixels.
  const zoom = entry.view.webContents.getZoomFactor();
  if (
    expected.x !== undefined &&
    (input.x === undefined ||
      input.y === undefined ||
      Math.abs(expected.x * zoom - input.x) > 1 ||
      Math.abs(expected.y! * zoom - input.y) > 1)
  )
    return false;
  entry.expectedInput = undefined;
  return true;
}

/** Detect navigation, scrolling, or resizing between image capture and native input. */
export function sameInputContext(a: BrowserInputContext, b: BrowserInputContext): boolean {
  return (
    a.url === b.url &&
    a.documentId === b.documentId &&
    a.width === b.width &&
    a.height === b.height &&
    a.scrollX === b.scrollX &&
    a.scrollY === b.scrollY
  );
}

/**
 * Send page-local Chromium input, never global OS mouse/keyboard events.
 * Exact one-use event fingerprints preserve manual takeover during multi-step drags.
 */
export async function executeBrowserInput(
  entry: BrowserSession,
  command: BrowserCommand,
  check: () => void,
  wait: (ms: number) => Promise<void>
): Promise<void> {
  const wc = entry.view.webContents;
  check();
  wc.focus();
  const driver = createBrowserInputDriver(entry, check);
  const { expect, dispatch } = driver;
  entry.driving = true;
  try {
    if (command.action === 'type_text' || command.action === 'press_key') {
      await executeBrowserKeyboard(command, driver);
    } else {
      const capture = entry.capture;
      if (
        !capture ||
        command.screenshot_id !== capture.image.screenshot_id ||
        Date.now() - capture.capturedAt > 60000
      )
        throw new Error(
          'Mouse control requires the latest screenshot_id. Take a fresh screenshot.'
        );
      const context = (await runBrowserDom(wc, 'input_context')) as BrowserInputContext;
      if (!sameInputContext(capture.context, context))
        throw new Error('Page or viewport changed since capture. Take a fresh screenshot.');
      /** Convert image pixels to viewport CSS pixels, including resized/HiDPI captures. */
      const point = (x: number | undefined, y: number | undefined) => {
        if (
          x === undefined ||
          y === undefined ||
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          x < 0 ||
          y < 0 ||
          x >= capture.image.width ||
          y >= capture.image.height
        )
          throw new Error('Mouse coordinates must be inside the screenshot image.');
        return {
          x: Math.floor((x * context.width) / capture.image.width),
          y: Math.floor((y * context.height) / capture.image.height),
        };
      };
      const start = point(command.x, command.y);
      const end = command.action === 'mouse_drag' ? point(command.end_x, command.end_y) : start;
      const button = command.button ?? 'left';
      const buttons = button === 'left' ? 1 : button === 'right' ? 2 : 4;
      const duration = command.milliseconds ?? 400;
      if (command.action === 'mouse_drag' && (duration < 100 || duration > 2000))
        throw new Error('Drag duration must be between 100 and 2000 milliseconds.');
      await dispatch('Input.dispatchMouseEvent', { type: 'mouseMoved', ...start });
      if (command.action === 'mouse_scroll') {
        // Use the actual scroll container under the cursor; avoid platform-dependent wheel phases.
        await runBrowserDom(wc, 'scroll_at', { ...start, pixels: command.pixels ?? 700 });
      } else if (command.action !== 'mouse_move') {
        await expect('pointerdown', start);
        await expect('click', end);
        let releasedAt = start;
        try {
          await dispatch(
            'Input.dispatchMouseEvent',
            { type: 'mousePressed', ...start, button, buttons, clickCount: 1 },
            { type: 'mouseDown', ...start, expires: Date.now() + 3000 }
          );
          if (command.action === 'mouse_drag') {
            for (let i = 1; i <= 12; i++) {
              // Do not issue debugger/DOM requests while a native drag is holding a button.
              await new Promise<void>((resolve) => setTimeout(resolve, duration / 12));
              check();
              releasedAt = {
                x: Math.round(start.x + ((end.x - start.x) * i) / 12),
                y: Math.round(start.y + ((end.y - start.y) * i) / 12),
              };
              await dispatch('Input.dispatchMouseEvent', {
                type: 'mouseMoved',
                ...releasedAt,
                button,
                buttons,
              });
            }
          }
        } finally {
          // Never leave an agent-owned mouse button held after cancellation or an error.
          driver.releaseMouse(releasedAt, button);
        }
      }
    }
    await wait(150);
    const deadline = Date.now() + 2000;
    while (await runBrowserDom(wc, 'input_pending')) {
      if (Date.now() >= deadline)
        throw new Error(
          'Browser did not acknowledge input. Take a fresh screenshot before retrying.'
        );
      await wait(50);
    }
    driver.flush();
    check();
  } finally {
    entry.driving = false;
    entry.expectedInput = undefined;
    entry.capture = undefined;
    if (!wc.isDestroyed()) await runBrowserDom(wc, 'clear_expected_input').catch(() => {});
  }
}
