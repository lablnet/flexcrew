/**
 * Flex Pilot's look at the screen through the desktop-control bridge: one
 * screenshot per turn (of the session's app window, or the display), plus the
 * zoom an `inspect` line asked for. After a turn that posted input it looks
 * again a few times, briefly, until the screen shows a change (an app can take
 * a moment to redraw), so the next turn is not planned on the screen as it was
 * before the input; when nothing changes in that time it says so. Observation is allowed only while the
 * desktop is free or the session holds it; the bridge enforces that.
 */

import { createHash } from 'node:crypto';
import { abortableDelay } from '../../../utils/async/abortableDelay.js';
import { isAppWindowMissing } from '../../desktopControl/appWindows.js';
import { changedRegion, type LumaGrid } from '../../desktopControl/frameChange.js';
import { imagePixelToLogicalPoint } from '../../desktopControl/coordinates.js';
import type { DesktopBounds, DesktopCaptureResult, DesktopControlBridge } from '../../../types/desktopControl.js';
import type { Rect } from '../grammar/types.js';
import type { Observation, ObservationPort, ObserveOptions } from '../planner/taskRunner.js';
import type { PilotFrame, PilotScreen } from './pilotScreen.js';
import type { PilotAppAccess } from './appAccess.js';
import { elementsFromTree, type PilotElements } from './elementTable.js';

/** Most tree nodes read per look; the table keeps the actionable ones. */
const TREE_NODES = 600;

/**
 * How long a look waits for the run's app to show a window, in tries and the pause between
 * them: an app Flex Pilot just opened can take a moment. Bounded, and the look then fails,
 * since a look at an app never widens to the screen.
 */
export const WINDOW_WAIT = { tries: 5, pauseMs: 400 } as const;

/** After input: how many more looks, and the pause before each, wait for the screen to change. */
export const CHANGE_WAIT = { tries: 6, pauseMs: 250 } as const;

export interface DesktopObserverDeps {
  bridge: Pick<DesktopControlBridge, 'observe'> & Partial<Pick<DesktopControlBridge, 'accessibility'>>;
  owner: string;
  screen: PilotScreen;
  /** The app window to look at, read at every look; the whole display when absent. */
  target?: { appName?: string; windowId?: string; pid?: number };
  /** Reads the app's controls only where the run may already act; without it none are read. */
  access?: Pick<PilotAppAccess, 'permits'>;
  displayId?: string;
  /** Told about each screenshot of the run's app, so the run can stay with that app's process. */
  seen?: (capture: DesktopCaptureResult) => void;
  /**
   * The screenshot's brightness grid, for telling a real change from none; without it (or when it
   * cannot be read) two screenshots count as the same only when they are identical.
   */
  signature?: (capture: DesktopCaptureResult) => LumaGrid | null;
  /** The wait between tries for a window; tests pass their own. */
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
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

interface Look {
  capture: DesktopCaptureResult;
  /** Only a digest and a small grid are kept: screenshots are large. */
  digest: string;
  grid: LumaGrid | null;
}

export class DesktopObserver implements ObservationPort {
  private changes = 0;
  private last: Omit<Look, 'capture'> | null = null;

  constructor(private readonly deps: DesktopObserverDeps) {}

  async observe(signal: AbortSignal, options: ObserveOptions = {}): Promise<(Observation & { frame: PilotFrame }) | null> {
    const { screen, target } = this.deps;
    let look = await this.look(signal);
    if (!look) return null;
    let changed = this.differs(look);
    const wait = this.deps.wait ?? abortableDelay;
    for (let attempt = 0; options.afterInput && !changed && attempt < CHANGE_WAIT.tries && !signal.aborted; attempt++) {
      await wait(CHANGE_WAIT.pauseMs, signal);
      // A look that fails while waiting keeps the one already taken.
      const again = await this.look(signal).catch(() => null);
      if (!again) break;
      look = again;
      changed = this.differs(look);
    }
    const { capture } = look;
    if (this.last !== null && changed) this.changes++;
    this.last = { digest: look.digest, grid: look.grid };
    if (target?.appName || target?.pid) this.deps.seen?.(capture);
    screen.observed(capture);
    const elements = await this.elements(capture, signal);
    return {
      frame: { capture, zoom: await this.zoom(capture, signal), ...(elements ? { elements } : {}) },
      changes: this.changes,
      ...(options.afterInput && !changed ? { unchanged: true } : {}),
    };
  }

  private async look(signal: AbortSignal): Promise<Look | null> {
    const capture = await this.capture(signal);
    if (!isCapture(capture)) return null;
    let grid: LumaGrid | null = null;
    try {
      grid = this.deps.signature?.(capture) ?? null;
    } catch {
      grid = null;
    }
    return { capture, digest: createHash('sha256').update(capture.dataUrl).digest('hex'), grid };
  }

  /** Whether this look shows the screen changed since the last one returned. */
  private differs(look: Look): boolean {
    const last = this.last;
    if (!last) return true;
    if (last.digest === look.digest) return false;
    if (!last.grid || !look.grid) return true;
    // A digest also changes for noise (a blinking caret, encoding); the grid says whether the picture did.
    return changedRegion(last.grid, look.grid, look.capture.imageWidth, look.capture.imageHeight) !== null;
  }

  /** One screenshot of the run's app (waiting a little for a window it is still opening) or of the display. */
  private async capture(signal: AbortSignal): Promise<unknown> {
    const { bridge, owner, target, displayId } = this.deps;
    const request = { action: 'capture' as const, windowId: target?.windowId, pid: target?.pid, appName: target?.appName, displayId };
    const wait = this.deps.wait ?? abortableDelay;
    for (let attempt = 1; ; attempt++) {
      try {
        return await bridge.observe(owner, request, signal);
      } catch (error) {
        if (!isAppWindowMissing(error) || attempt >= WINDOW_WAIT.tries || signal.aborted) throw error;
        await wait(WINDOW_WAIT.pauseMs, signal);
      }
    }
  }

  /**
   * The numbered controls of the run's app, for `press #N`. Only for a run aimed at an app the
   * run may already act in (never asking here); a tree that cannot be read is left out.
   */
  private async elements(capture: DesktopCaptureResult, signal: AbortSignal): Promise<PilotElements | undefined> {
    const { bridge, owner, target, access } = this.deps;
    if (!bridge.accessibility || !access || !(target?.appName || target?.pid)) return undefined;
    try {
      if (!(await access.permits({ screenshotId: capture.screenshot_id, target }))) return undefined;
      const tree = await bridge.accessibility(
        owner,
        { action: 'inspect_tree', pid: target.pid, windowId: target.windowId ?? capture.window?.windowId, appName: target.appName, maxNodes: TREE_NODES },
        signal,
      );
      return 'nodes' in tree ? elementsFromTree(tree, capture) : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * The zoom an `inspect` asked for; a zoom that cannot be taken is left out, not an error.
   * A run aimed at an app zooms inside that app's windows only (the service decides how much of
   * the app a picture can show), never into a slice of the screen where another app may lie.
   */
  private async zoom(capture: DesktopCaptureResult, signal: AbortSignal): Promise<DesktopCaptureResult | undefined> {
    const region = this.deps.screen.takeZoom();
    if (!region) return undefined;
    const { target } = this.deps;
    const aimed = Boolean(target?.appName || target?.pid);
    const windowId = capture.window?.windowId;
    if (aimed && !windowId) return undefined;
    try {
      const zoom = await this.deps.bridge.observe(
        this.deps.owner,
        aimed
          ? { action: 'capture', windowId, pid: target?.pid, appName: target?.appName, region: rectToLogical(region, capture) }
          : { action: 'capture', target: 'region', region: rectToLogical(region, capture), displayId: capture.displayId },
        signal,
      );
      return isCapture(zoom) ? zoom : undefined;
    } catch {
      return undefined;
    }
  }
}
