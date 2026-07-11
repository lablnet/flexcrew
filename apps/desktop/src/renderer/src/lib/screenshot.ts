/** Pure state of the screenshot picker. Capturing and staging happen in the host. */
import type { CaptureResult, CaptureSource, CaptureSourceList } from '../../../shared/types/capture.js';

export type ScreenshotState =
  | { phase: 'closed' }
  | { phase: 'loading' }
  | { phase: 'choosing'; sources: CaptureSource[]; busy: boolean; error?: string }
  /** macOS has not allowed screen recording yet: explain it instead of failing. */
  | { phase: 'permission' };

export type ScreenshotEvent =
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'sources'; list: CaptureSourceList }
  | { type: 'capture-started' }
  | { type: 'capture-finished'; result: CaptureResult }
  | { type: 'failed'; message: string };

export const SCREENSHOT_CLOSED: ScreenshotState = { phase: 'closed' };

export function screenshotReducer(state: ScreenshotState, event: ScreenshotEvent): ScreenshotState {
  switch (event.type) {
    case 'open':
      return { phase: 'loading' };
    case 'close':
      return SCREENSHOT_CLOSED;
    case 'sources':
      if (state.phase !== 'loading') return state;
      return event.list.status === 'ok' ? { phase: 'choosing', sources: event.list.sources, busy: false } : { phase: 'permission' };
    case 'capture-started':
      return state.phase === 'choosing' ? { ...state, busy: true, error: undefined } : state;
    case 'capture-finished':
      if (event.result.status === 'permission-needed') return { phase: 'permission' };
      if (event.result.status === 'captured') return SCREENSHOT_CLOSED;
      if (state.phase !== 'choosing') return state;
      // Cancelling the area selection brings the picker back; a failure says why.
      return { ...state, busy: false, error: event.result.status === 'failed' ? event.result.message : undefined };
    case 'failed':
      return state.phase === 'choosing' ? { ...state, busy: false, error: event.message } : { phase: 'choosing', sources: [], busy: false, error: event.message };
    default:
      return state;
  }
}

/** Screens first, then windows, each in the order the system reports them. */
export function groupCaptureSources(sources: readonly CaptureSource[]): { screens: CaptureSource[]; windows: CaptureSource[] } {
  return { screens: sources.filter(source => source.kind === 'screen'), windows: sources.filter(source => source.kind === 'window') };
}

export const SCREEN_RECORDING_EXPLANATION =
  'To take screenshots, macOS must allow FlexCrew to record the screen. Open System Settings, turn on FlexCrew under Screen & System Audio Recording, then restart FlexCrew. FlexCrew only captures when you ask it to.';
