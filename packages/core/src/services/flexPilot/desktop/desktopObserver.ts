/**
 * Flex Pilot's look at the screen through the desktop-control bridge: one
 * screenshot per turn (of the session's app window, or the display), plus the
 * zoom an `inspect` line asked for. Observation is allowed only while the
 * desktop is free or the session holds it; the bridge enforces that.
 */

import { createHash } from 'node:crypto';
import { imagePixelToLogicalPoint } from '../../desktopControl/coordinates.js';
import type { DesktopBounds, DesktopCaptureResult, DesktopControlBridge } from '../../../types/desktopControl.js';
import type { Rect } from '../grammar/types.js';
import type { Observation, ObservationPort } from '../planner/taskRunner.js';
import type { PilotFrame, PilotScreen } from './pilotScreen.js';

export interface DesktopObserverDeps {
  bridge: Pick<DesktopControlBridge, 'observe'>;
  owner: string;
  screen: PilotScreen;
  /** The app window to look at; the whole display when absent. */
  target?: { appName?: string; windowId?: string };
  displayId?: string;
}

function isCapture(value: unknown): value is DesktopCaptureResult {
  return typeof value === 'object' && value !== null && (value as { kind?: unknown }).kind === 'desktop_screenshot';
}

/** A screenshot-pixel rectangle as the OS points it covers. */
export function rectToLogical(rect: Rect, capture: DesktopCaptureResult): DesktopBounds {
  const { imageWidth, imageHeight, logicalBounds } = capture;
  const a = imagePixelToLogicalPoint(rect.x, rect.y, imageWidth, imageHeight, logicalBounds);
  const b = imagePixelToLogicalPoint(rect.x + rect.w, rect.y + rect.h, imageWidth, imageHeight, logicalBounds);
  return { x: a.x, y: a.y, width: Math.max(1, b.x - a.x), height: Math.max(1, b.y - a.y) };
}

export class DesktopObserver implements ObservationPort {
  private changes = 0;
  private lastImage: string | null = null;

  constructor(private readonly deps: DesktopObserverDeps) {}

  async observe(signal: AbortSignal): Promise<(Observation & { frame: PilotFrame }) | null> {
    const { bridge, owner, screen, target, displayId } = this.deps;
    const capture = await bridge.observe(owner, { action: 'capture', windowId: target?.windowId, appName: target?.appName, displayId }, signal);
    if (!isCapture(capture)) return null;
    // Only a digest is kept: screenshots are large, and equality is all the repeat check needs.
    const digest = createHash('sha256').update(capture.dataUrl).digest('hex');
    if (this.lastImage !== null && digest !== this.lastImage) this.changes++;
    this.lastImage = digest;
    screen.observed(capture);
    return { frame: { capture, zoom: await this.zoom(capture, signal) }, changes: this.changes };
  }

  /** The zoom an `inspect` asked for; a zoom that cannot be taken is left out, not an error. */
  private async zoom(capture: DesktopCaptureResult, signal: AbortSignal): Promise<DesktopCaptureResult | undefined> {
    const region = this.deps.screen.takeZoom();
    if (!region) return undefined;
    try {
      const zoom = await this.deps.bridge.observe(
        this.deps.owner,
        { action: 'capture', target: 'region', region: rectToLogical(region, capture), displayId: capture.displayId },
        signal,
      );
      return isCapture(zoom) ? zoom : undefined;
    } catch {
      return undefined;
    }
  }
}
