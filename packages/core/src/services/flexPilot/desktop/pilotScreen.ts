/**
 * What one Flex Pilot session knows about the screen between commands: the
 * latest screenshot (commands' coordinates refer to it), a zoom the planner
 * asked for, where the pointer went, and what is held down. Shared by the
 * observer, the executor and the turn context; one per session.
 */

import type { DesktopCaptureResult } from '../../../types/desktopControl.js';
import type { Rect } from '../grammar/types.js';
import type { StepContext } from './desktopSteps.js';

/** A look at the screen as the planner gets it: the screenshot and, after `inspect`, a zoom of part of it. */
export interface PilotFrame {
  capture: DesktopCaptureResult;
  zoom?: DesktopCaptureResult;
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
