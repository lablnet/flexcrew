import type { DesktopCaptureResult, DesktopWindowInfo } from '@flexcrew/core/types/desktopControl.js';
import { sameWindowGeometry } from './coordinates.js';
import type { NativeHelperClient } from './nativeHelperClient.js';

interface CaptureRecord {
  capture: DesktopCaptureResult;
  capturedAt: number;
}

const CAPTURE_TTL_MS = 60_000;
const MAX_CAPTURES = 20;

/**
 * Bounded in-memory store for recent desktop captures and freshness checks.
 */
export class CaptureRegistry {
  private readonly captures = new Map<string, CaptureRecord>();

  record(capture: DesktopCaptureResult): void {
    this.captures.set(capture.screenshot_id, { capture, capturedAt: Date.now() });
    if (this.captures.size > MAX_CAPTURES) {
      const oldest = this.captures.keys().next().value;
      if (oldest) this.captures.delete(oldest);
    }
  }

  getCapture(screenshotId: string): DesktopCaptureResult | undefined {
    return this.captures.get(screenshotId)?.capture;
  }

  async getFreshCaptureOrThrow(
    screenshotId: string | undefined,
    helper: NativeHelperClient
  ): Promise<DesktopCaptureResult> {
    if (!screenshotId) {
      throw new Error('Mouse actions require screenshot_id from desktop_observe.');
    }
    const rec = this.captures.get(screenshotId);
    if (!rec || Date.now() - rec.capturedAt > CAPTURE_TTL_MS) {
      throw new Error('screenshot_id is missing or expired. Take a fresh screenshot first.');
    }
    if (rec.capture.window) {
      const windows = await helper.call<DesktopWindowInfo[]>('list_windows', { includeMinimized: true });
      const liveWin = windows.find((w) => w.windowId === rec.capture.window?.windowId);
      if (liveWin && !sameWindowGeometry(liveWin.bounds, rec.capture.window.bounds)) {
        throw new Error('Target window moved or resized since capture. Take a fresh screenshot.');
      }
    }
    return rec.capture;
  }
}
