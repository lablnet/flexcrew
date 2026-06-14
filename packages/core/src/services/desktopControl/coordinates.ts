import type { DesktopBounds } from '../../types/desktopControl.js';

/**
 * Convert normalized 0–999 Gemini coordinates to image pixel coordinates.
 */
export function denormalizeGeminiCoordinate(
  normalized: number,
  dimensionPx: number
): number {
  const clamped = Math.max(0, Math.min(999, normalized));
  return Math.floor((clamped / 1000) * dimensionPx);
}

/**
 * Convert image pixel coordinates inside a captured bounds rectangle to global OS logical points.
 */
export function imagePixelToLogicalPoint(
  imgX: number,
  imgY: number,
  imageWidth: number,
  imageHeight: number,
  logicalBounds: DesktopBounds
): { x: number; y: number } {
  const safeW = Math.max(1, imageWidth);
  const safeH = Math.max(1, imageHeight);
  const clampedX = Math.max(0, Math.min(safeW - 1, imgX));
  const clampedY = Math.max(0, Math.min(safeH - 1, imgY));
  return {
    x: Math.round(logicalBounds.x + (clampedX / safeW) * logicalBounds.width),
    y: Math.round(logicalBounds.y + (clampedY / safeH) * logicalBounds.height),
  };
}
