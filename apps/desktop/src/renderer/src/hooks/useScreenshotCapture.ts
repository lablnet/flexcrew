import { useCallback, useEffect, useReducer, useRef, type RefObject } from 'react';
import type { MessageAttachment } from '../../../shared/types.js';
import type { CaptureResult } from '../../../shared/types/capture.js';
import { SCREENSHOT_CLOSED, screenshotReducer } from '../lib/screenshot.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

interface ScreenshotOptions {
  /** Adds an already-staged attachment to this composer. */
  addAttachments: (attachments: MessageAttachment[]) => void;
  /** The composer's field; a hidden composer (another page is showing) ignores shortcut captures. */
  fieldRef: RefObject<HTMLElement | null>;
}

/**
 * Screenshot picker of a composer: list screens and windows, capture one or a dragged area, and
 * attach the result. Also receives captures made with the global shortcut.
 */
export function useScreenshotCapture({ addAttachments, fieldRef }: ScreenshotOptions) {
  const [state, dispatch] = useReducer(screenshotReducer, SCREENSHOT_CLOSED);
  const add = useRef(addAttachments);
  add.current = addAttachments;
  const isVisible = useCallback(() => !!fieldRef.current && fieldRef.current.offsetParent !== null, [fieldRef]);

  useEffect(() => {
    const offCaptured = window.agentApi.onScreenshotCaptured(attachments => {
      if (isVisible()) add.current(attachments);
    });
    const offProblem = window.agentApi.onScreenshotProblem(result => {
      if (isVisible() && result.status === 'permission-needed') dispatch({ type: 'capture-finished', result });
    });
    return () => { offCaptured(); offProblem(); };
  }, [isVisible]);

  const open = useCallback(() => {
    dispatch({ type: 'open' });
    window.agentApi.listCaptureSources().then(
      list => dispatch({ type: 'sources', list }),
      error => dispatch({ type: 'failed', message: ipcErrorMessage(error, 'The list of screens and windows could not be loaded.') }),
    );
  }, []);

  const run = useCallback(async (capture: () => Promise<CaptureResult>) => {
    dispatch({ type: 'capture-started' });
    try {
      const result = await capture();
      if (result.status === 'captured') add.current(result.attachments);
      dispatch({ type: 'capture-finished', result });
    } catch (error) {
      dispatch({ type: 'failed', message: ipcErrorMessage(error, 'The screenshot could not be taken.') });
    }
  }, []);

  return {
    state,
    open,
    close: useCallback(() => dispatch({ type: 'close' }), []),
    captureArea: useCallback(() => void run(() => window.agentApi.captureRegion()), [run]),
    captureSource: useCallback((id: string) => void run(() => window.agentApi.captureSource(id)), [run]),
    openPermissionSettings: useCallback(() => void window.agentApi.openCapturePermissionSettings(), []),
  };
}

export type ScreenshotController = ReturnType<typeof useScreenshotCapture>;
