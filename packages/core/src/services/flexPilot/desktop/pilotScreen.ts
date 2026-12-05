/**
 * What one Flex Pilot session knows about the screen between commands: the
 * latest screenshot (commands' coordinates refer to it), a zoom the planner
 * asked for, where the pointer went, and what is held down. Shared by the
 * observer, the executor and the turn context; one per session.
 */

import type { DesktopCaptureResult } from '../../../types/desktopControl.js';
import type { Rect } from '../grammar/types.js';
import type { FrameView, PlannerImage } from '../planner/modelPlanner.js';
import type { StepContext } from './desktopSteps.js';
import type { PilotElements } from './elementTable.js';

/** A look at the screen as the planner gets it: the screenshot and, after `inspect`, a zoom of part of it. */
export interface PilotFrame {
  capture: DesktopCaptureResult;
  zoom?: DesktopCaptureResult;
  /** The run's app's numbered controls on this screenshot, when they could be read. */
  elements?: PilotElements;
}

function isPilotFrame(frame: unknown): frame is PilotFrame {
  const capture = (frame as { capture?: { kind?: unknown } } | null)?.capture;
  return typeof frame === 'object' && frame !== null && capture?.kind === 'desktop_screenshot';
}

/** The screenshot of a frame as a picture for a model, or null. */
export function pilotFrameImage(frame: unknown): PlannerImage | null {
  return isPilotFrame(frame) ? { dataUrl: frame.capture.dataUrl, label: 'Screenshot:' } : null;
}

/** A frame as the planner reads it: the screenshot's size, the screenshot, and the zoom if there is one. */
export function pilotFrameView(frame: unknown): FrameView | null {
  if (!isPilotFrame(frame)) return null;
  const { capture, zoom } = frame;
  const images: PlannerImage[] = [{ dataUrl: capture.dataUrl, label: 'Screenshot:' }];
  if (zoom) images.push({ dataUrl: zoom.dataUrl, label: 'Zoom of the region you inspected (its coordinates are not screenshot coordinates):' });
  return { width: capture.imageWidth, height: capture.imageHeight, images, ...(frame.elements ? { elements: frame.elements } : {}) };
}

export class PilotScreen {
  private capture: DesktopCaptureResult | null = null;
  private pendingZoom: Rect | null = null;
  private heldKeys: string[] = [];
  private pointerAt: { x: number; y: number } | null = null;
  private mouseDown = false;

  /** The screenshot commands are planned on, or null before the first look. */
  get latest(): DesktopCaptureResult | null {
    return this.capture;
  }

  get held(): readonly string[] {
    return this.heldKeys;
  }

  get mouseHeld(): boolean {
    return this.mouseDown;
  }

  /** A new look: coordinates now refer to it. The pointer stays where it was. */
  observed(capture: DesktopCaptureResult): void {
    this.capture = capture;
  }

  /** Zoom into `region` (screenshot pixels) on the next look; the latest request wins. */
  requestZoom(region: Rect): void {
    this.pendingZoom = { ...region };
  }

  /** The zoom to take on this look, once. */
  takeZoom(): Rect | null {
    const zoom = this.pendingZoom;
    this.pendingZoom = null;
    return zoom;
  }

  pointerMoved(x: number, y: number): void {
    this.pointerAt = { x, y };
  }

  hold(key: string): void {
    if (!this.heldKeys.includes(key)) this.heldKeys.push(key);
  }

  /** Release one key (true when it was held) or all of them. */
  release(key: string | 'all'): boolean {
    if (key === 'all') {
      this.heldKeys = [];
      return true;
    }
    const before = this.heldKeys.length;
    this.heldKeys = this.heldKeys.filter((k) => k !== key);
    return this.heldKeys.length !== before;
  }

  setMouseHeld(down: boolean): void {
    this.mouseDown = down;
  }

  /** What `desktopStepFor` needs. */
  stepContext(): StepContext {
    return { held: [...this.heldKeys], mouseHeld: this.mouseDown, pointer: this.pointerAt && { ...this.pointerAt } };
  }

  /** Forget everything held: on Stop, pause or a new task nothing stays pressed in our books. */
  reset(): void {
    this.heldKeys = [];
    this.mouseDown = false;
    this.pendingZoom = null;
  }
}
