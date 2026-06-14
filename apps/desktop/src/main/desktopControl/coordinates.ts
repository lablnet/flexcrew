import type { DesktopBounds } from '@flexcrew/core/types/desktopControl.js';
import { imagePixelToLogicalPoint as convertPixelToLogical } from '@flexcrew/core/services/desktopControl/coordinates.js';

export function imagePixelToLogicalPoint(
  imgX: number,
  imgY: number,
  imageWidth: number,
  imageHeight: number,
  logicalBounds: DesktopBounds
): { x: number; y: number } {
  if (!Number.isFinite(imgX) || !Number.isFinite(imgY)) {
    throw new Error('Mouse coordinates must be finite numbers.');
  }
  if (imgX < 0 || imgY < 0 || imgX >= imageWidth || imgY >= imageHeight) {
    throw new Error(
      `Mouse coordinates (${imgX}, ${imgY}) must be inside screenshot (${imageWidth}x${imageHeight}).`
    );
  }
  return convertPixelToLogical(imgX, imgY, imageWidth, imageHeight, logicalBounds);
}

export function sameWindowGeometry(a?: DesktopBounds, b?: DesktopBounds): boolean {
  if (!a || !b) return true;
  return (
    Math.abs(a.x - b.x) <= 4 &&
    Math.abs(a.y - b.y) <= 4 &&
    Math.abs(a.width - b.width) <= 4 &&
    Math.abs(a.height - b.height) <= 4
  );
}
