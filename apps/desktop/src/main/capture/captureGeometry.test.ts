import { describe, expect, it } from 'vitest';
import {
  MAX_CAPTURE_EDGE, captureSizeFor, isCaptureSourceId, mayRequestScreenshot, normalizeRegion, regionInPixels, screenshotName,
} from './captureGeometry.js';

const display = { width: 1440, height: 900 };

describe('screenshot regions', () => {
  it('accepts a drag in any direction and rounds it', () => {
    expect(normalizeRegion({ x: 100.4, y: 50.6, width: 300, height: 200 }, display)).toEqual({ x: 100, y: 51, width: 300, height: 200 });
    expect(normalizeRegion({ x: 400, y: 250, width: -300, height: -200 }, display)).toEqual({ x: 100, y: 50, width: 300, height: 200 });
  });

  it('clamps to the display', () => {
    expect(normalizeRegion({ x: -50, y: -20, width: 200, height: 100 }, display)).toEqual({ x: 0, y: 0, width: 150, height: 80 });
    expect(normalizeRegion({ x: 1400, y: 880, width: 500, height: 500 }, display)).toEqual({ x: 1400, y: 880, width: 40, height: 20 });
  });

  it('rejects clicks, off-screen regions and malformed input', () => {
    expect(normalizeRegion({ x: 10, y: 10, width: 3, height: 300 }, display)).toBeNull();
    expect(normalizeRegion({ x: 5000, y: 5000, width: 100, height: 100 }, display)).toBeNull();
    for (const bad of [null, undefined, 'x', 42, {}, { x: 1, y: 1, width: 'a', height: 5 }, { x: NaN, y: 0, width: 50, height: 50 }, { x: 0, y: 0, width: Infinity, height: 50 }]) {
      expect(normalizeRegion(bad, display)).toBeNull();
    }
  });

  it('maps a region to image pixels on a high-density display and stays inside the image', () => {
    const image = { width: 2880, height: 1800 };
    expect(regionInPixels({ x: 100, y: 50, width: 300, height: 200 }, display, image)).toEqual({ x: 200, y: 100, width: 600, height: 400 });
    const edge = regionInPixels({ x: 1400, y: 880, width: 40, height: 20 }, display, image);
    expect(edge.x + edge.width).toBeLessThanOrEqual(image.width);
    expect(edge.y + edge.height).toBeLessThanOrEqual(image.height);
    // An image scaled down below the display size still yields a non-empty crop.
    expect(regionInPixels({ x: 0, y: 0, width: 8, height: 8 }, display, { width: 144, height: 90 })).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('bounds the capture size', () => {
    expect(captureSizeFor(display, 2)).toEqual({ width: 2880, height: 1800 });
    const huge = captureSizeFor({ width: 5120, height: 2880 }, 2);
    expect(Math.max(huge.width, huge.height)).toBe(MAX_CAPTURE_EDGE);
    expect(huge.width / huge.height).toBeCloseTo(5120 / 2880, 2);
    expect(captureSizeFor(display, NaN)).toEqual(display);
    expect(captureSizeFor(display, 0)).toEqual(display);
  });

  it('names screenshots by local time', () => {
    expect(screenshotName(new Date(2026, 10, 25, 9, 5, 7))).toBe('Screenshot_2026-11-25_at_09.05.07.png');
  });

  it('accepts only system source ids', () => {
    expect(isCaptureSourceId('screen:1:0')).toBe(true);
    expect(isCaptureSourceId('window:48213:0')).toBe(true);
    for (const bad of ['', 'screen', 'file:///etc/passwd', 'window:1:0; rm', 42, null, 'screen:a:0']) expect(isCaptureSourceId(bad)).toBe(false);
  });

  it('lets only the application main frame ask for a screenshot', () => {
    expect(mayRequestScreenshot({ senderIsApplication: true, isMainFrame: true })).toBe(true);
    expect(mayRequestScreenshot({ senderIsApplication: true, isMainFrame: false })).toBe(false);
    expect(mayRequestScreenshot({ senderIsApplication: false, isMainFrame: true })).toBe(false);
  });
});
