import type { BrowserSession } from './datahubBrowserSession.js';
import { runBrowserDom } from './datahubDocument.js';

/** Deliver trusted Chromium input to this page without touching OS-wide input or app shortcuts. */
export function createBrowserInputDriver(entry: BrowserSession, check: () => void) {
  const wc = entry.view.webContents;
  let failure: unknown;
  /** Queue a protocol message, retaining failures until the completed gesture is acknowledged. */
  const sendMouse = (params: Record<string, unknown>) => {
    const response = wc.debugger.sendCommand('Input.dispatchMouseEvent', params);
    // Chromium can withhold protocol ACKs during gestures. DOM event delivery is
    // acknowledged separately; retain explicit protocol failures without blocking input.
    void response.catch((error: unknown) => {
      failure = error;
    });
  };
  /** Register a one-use event fingerprint before Chromium delivers trusted native input. */
  const expect = async (
    type: string,
    extra: { x?: number; y?: number; key?: string }
  ) => {
    await runBrowserDom(wc, 'expect_input', { expectedInput: { type, ...extra } });
    check();
  };
  /** Dispatch a fixed browser input command without blocking a held-button gesture on its ACK. */
  const dispatch = async (
    method: 'Input.dispatchMouseEvent' | 'Input.dispatchKeyEvent' | 'Input.insertText',
    params: Record<string, unknown>,
    native?: BrowserSession['expectedInput']
  ) => {
    check();
    if (native) entry.expectedInput = native;
    if (method === 'Input.dispatchMouseEvent') {
      sendMouse(params);
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    } else await wc.debugger.sendCommand(method, params);
  };
  /** Release only our button, even when cancellation has invalidated further interaction. */
  const releaseMouse = (point: { x: number; y: number }, button: 'left' | 'middle' | 'right') => {
    if (!wc.isDestroyed())
      sendMouse({ type: 'mouseReleased', ...point, button, buttons: 0, clickCount: 1 });
  };
  /** Surface any protocol rejection after the DOM has acknowledged actual input delivery. */
  const flush = () => {
    if (failure) throw failure;
    check();
  };
  return { wc, expect, dispatch, releaseMouse, flush };
}
export type BrowserInputDriver = ReturnType<typeof createBrowserInputDriver>;
