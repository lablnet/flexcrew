import { describe, expect, it } from 'vitest';
import type { DesktopCaptureResult } from '../../../src/types/desktopControl.js';
import { parseAll, type PilotCommand, type PilotElementTable } from '../../../src/services/flexPilot/index.js';
import { MAX_OVERLAY_SHAPES, OverlayScene } from '../../../src/services/flexPilot/desktop/overlayScene.js';

// 800x600 screenshot of the 400x300-point area at (100, 50): two pixels per point.
const shot: DesktopCaptureResult = {
  kind: 'desktop_screenshot', screenshot_id: 'shot', mimeType: 'image/png', dataUrl: 'data:,', imageWidth: 800, imageHeight: 600,
  logicalBounds: { x: 100, y: 50, width: 400, height: 300 }, scaleFactor: 2, targetType: 'window', capturedAt: 0,
};
const table: PilotElementTable = { get: (n) => (n === 1 ? { role: 'AXButton', title: 'Send', ref: 'r1', bounds: { x: 200, y: 100, w: 80, h: 40 } } : n === 2 ? { role: 'AXButton', title: 'Ghost' } : undefined) };

function lines(text: string): PilotCommand[] {
  return parseAll(text, { width: 800, height: 600, elements: table }).filter((l): l is PilotCommand => (l as { kind?: string }).kind !== 'rejected');
}

function scene(text: string): OverlayScene {
  const s = new OverlayScene();
  for (const c of lines(text)) expect(s.apply(c, shot), c.raw).toEqual({ ok: true });
  return s;
}

describe('the overlay scene', () => {
  it('places shapes in screen points through the screenshot they were written for', () => {
    const s = scene('box 200 100 80 40 "Send here" color=blue\narrow 0 0 200 100\nstep 2 400 300 "then this"\npoint 600 400 "here"\n');
    expect(s.current).toEqual([
      { id: '~1', color: '#007aff', kind: 'box', at: { x: 200, y: 100 }, w: 40, h: 20, label: 'Send here' },
      { id: '~2', color: '#ff9500', kind: 'arrow', from: { x: 100, y: 50 }, to: { x: 200, y: 100 } },
      { id: '~3', color: '#ff9500', kind: 'step', at: { x: 300, y: 200 }, n: 2, label: 'then this' },
      { id: '~4', color: '#ff9500', kind: 'pointer', at: { x: 400, y: 250 }, label: 'here' },
    ]);
  });

  it('shows an answer with no place by the user\'s pointer, or near the corner when that is not known', () => {
    const [answer] = lines('answer "Use File > New Folder"\n');
    const atPointer = new OverlayScene();
    expect(atPointer.apply(answer!, shot, { x: 300, y: 120 })).toEqual({ ok: true });
    expect(atPointer.current[0]).toMatchObject({ kind: 'card', at: { x: 300, y: 120 }, text: 'Use File > New Folder' });
    const unknown = new OverlayScene();
    expect(unknown.apply(answer!, shot)).toEqual({ ok: true });
    // 24 screenshot pixels in from the corner: 12 points at two pixels per point.
    expect(unknown.current[0]).toMatchObject({ kind: 'card', at: { x: 112, y: 62 } });
    // An answer that names a place still goes there.
    const placed = scene('answer 400 300 "here"\n');
    expect(placed.current[0]).toMatchObject({ kind: 'card', at: { x: 300, y: 200 }, text: 'here' });
  });

  it('draws on an element by its box, and refuses one with no place', () => {
    const s = scene('box #1 "the button"\npoint #1 "press"\n');
    expect(s.current[0]).toMatchObject({ kind: 'box', at: { x: 200, y: 100 }, w: 40, h: 20 });
    expect(s.current[1]).toMatchObject({ kind: 'pointer', at: { x: 220, y: 110 } });
    const [ghost] = lines('box #2\n');
    expect(new OverlayScene().apply(ghost!, shot)).toEqual({ ok: false, error: 'that element has no place on screen' });
  });

  it('moves a drawing drawn again under the same id, erases and clears', () => {
    const s = scene('box 10 10 20 20 @a\nbox 50 50 20 20 @b\nbox 100 100 20 20 @a\n');
    expect(s.current.map((x) => [x.id, x.kind === 'box' && x.at.x])).toEqual([['b', 125], ['a', 150]]);
    expect(s.apply(lines('erase @b\n')[0]!, shot)).toEqual({ ok: true });
    expect(s.current.map((x) => x.id)).toEqual(['a']);
    s.apply(lines('box 300 300 10 10\n')[0]!, shot);
    s.apply(lines('erase 290 290 50 50\n')[0]!, shot);
    expect(s.current.map((x) => x.id)).toEqual(['a']);
    s.apply(lines('clear\n')[0]!, shot);
    expect(s.current).toEqual([]);
  });

  it('turns ink into a stroke and text into plain data with fixed colours', () => {
    const s = scene('pen 100 100 20 0 0 20\ncard 10 10 "Line one\\nline two" color=#11223344\n');
    expect(s.current[0]).toMatchObject({ kind: 'stroke', points: [{ x: 150, y: 100 }, { x: 160, y: 100 }, { x: 160, y: 110 }] });
    expect(s.current[1]).toMatchObject({ kind: 'card', color: '#11223344' });
    expect(typeof (s.current[1] as { text: string }).text).toBe('string');
  });

  it('keeps at most the newest shapes', () => {
    const s = new OverlayScene();
    for (let i = 0; i < MAX_OVERLAY_SHAPES + 5; i++) s.apply(lines(`box ${i} 1 5 5\n`)[0]!, shot);
    expect(s.current).toHaveLength(MAX_OVERLAY_SHAPES);
    expect(s.current[0]).toMatchObject({ id: '~6' });
  });

  it('shows nothing for a line that is not a drawing', () => {
    expect(new OverlayScene().apply(lines('click 1 1\n')[0]!, shot)).toEqual({ ok: false, error: "'click' is not something the overlay shows" });
  });
});
