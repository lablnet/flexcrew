import { describe, expect, it } from 'vitest';
import { CHANGE_GRID, changedRegion, lumaGrid } from '../../../src/services/desktopControl/frameChange.js';

/** A white BGRA picture with optional dark blocks. */
function picture(width: number, height: number, blocks: Array<{ x: number; y: number; w: number; h: number; v?: number }> = []): Uint8Array {
  const px = new Uint8Array(width * height * 4).fill(255);
  for (const b of blocks) {
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) px.fill(b.v ?? 20, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  return px;
}

describe('screen change detection', () => {
  const W = 1280, H = 800;
  const blank = lumaGrid(picture(W, H), W, H);

  it('sees nothing on a still screen, and everything on the first look', () => {
    expect(changedRegion(blank, lumaGrid(picture(W, H), W, H), W, H)).toBeNull();
    expect(changedRegion(null, blank, W, H)).toEqual({ x: 0, y: 0, w: W, h: H });
  });

  it('sees one typed character and says where', () => {
    const typed = lumaGrid(picture(W, H, [{ x: 600, y: 400, w: 6, h: 8 }]), W, H);
    const region = changedRegion(blank, typed, W, H)!;
    expect(region).not.toBeNull();
    expect(region.x).toBeLessThanOrEqual(600);
    expect(region.x + region.w).toBeGreaterThanOrEqual(605);
    expect(region.w).toBeLessThanOrEqual(15);
  });

  it('ignores a change below the threshold', () => {
    const faint = lumaGrid(picture(W, H, [{ x: 0, y: 0, w: W, h: H, v: 252 }]), W, H);
    expect(changedRegion(blank, faint, W, H)).toBeNull();
  });

  it('reads red and blue from the right bytes', () => {
    const red = new Uint8Array([0, 0, 255, 255]); // BGRA: pure red
    expect(lumaGrid(red, 1, 1, 'bgra', { cols: 1, rows: 1 }).luma[0]).toBe(76);
    expect(lumaGrid(red, 1, 1, 'rgba', { cols: 1, rows: 1 }).luma[0]).toBe(28);
  });

  it('keeps its size whatever the picture, and survives a short buffer', () => {
    expect(blank.luma.length).toBe(CHANGE_GRID.cols * CHANGE_GRID.rows);
    expect(lumaGrid(new Uint8Array(10), 100, 100).luma.every((v) => v === 0)).toBe(true);
  });
});
