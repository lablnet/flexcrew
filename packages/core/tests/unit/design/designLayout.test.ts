import { describe, expect, it } from 'vitest';
import type { DesignArtboard, DesignElement } from '../../../src/types/design.js';
import {
  checkArtboardLayout,
  estimateTextMetrics,
  fitTextHeights,
  formatLayoutProblems,
  stackChildren,
} from '../../../src/services/design/designLayout.js';

const text = (id: string, over: Partial<DesignElement>): DesignElement => ({
  id,
  type: 'text',
  name: id,
  x: 0,
  y: 0,
  width: 200,
  height: 24,
  fontSize: 16,
  text: 'Hello',
  ...over,
});

const board = (elements: DesignElement[]): DesignArtboard => ({
  id: 'ab',
  name: 'Home',
  width: 390,
  height: 844,
  background: '#fff',
  elements,
});

describe('estimateTextMetrics', () => {
  it('wraps long text onto several lines', () => {
    const m = estimateTextMetrics(text('t', { text: "Baby Emma's Dashboard", fontSize: 22, fontWeight: 700, width: 150 }), 150);
    expect(m.lines).toBeGreaterThan(1);
    expect(m.height).toBeGreaterThan(22 * 1.4);
  });

  it('counts explicit newlines', () => {
    expect(estimateTextMetrics(text('t', { text: 'a\nb\nc', width: 300 }), 300).lines).toBe(3);
  });
});

describe('checkArtboardLayout', () => {
  it('reports a wrapped title that collides with the subtitle below it', () => {
    const problems = checkArtboardLayout(
      board([
        text('title', { y: 20, width: 150, height: 28, fontSize: 22, fontWeight: 700, text: "Baby Emma's Dashboard" }),
        text('subtitle', { y: 52, width: 200, height: 18, fontSize: 13, text: '3 months old' }),
      ]),
    );
    const overlap = problems.find((p) => p.kind === 'overlap');
    expect(overlap?.severity).toBe('error');
    expect(overlap?.message).toContain('Move "subtitle" down to y=');
  });

  it('accepts text that is stacked with spacing', () => {
    const problems = checkArtboardLayout(
      board([
        text('title', { y: 20, width: 350, height: 30, fontSize: 22, fontWeight: 700, text: "Baby Emma's Dashboard" }),
        text('subtitle', { y: 60, width: 200, height: 18, fontSize: 13, text: '3 months old' }),
      ]),
    );
    expect(problems).toEqual([]);
  });

  it('treats a surface fully containing a sibling as layering', () => {
    const card: DesignElement = { id: 'card', type: 'card', name: 'card', x: 10, y: 10, width: 300, height: 100 };
    expect(checkArtboardLayout(board([card, text('label', { x: 24, y: 24, width: 100, height: 24 })]))).toEqual([]);
  });

  it('flags two partially overlapping cards and honours allowOverlap', () => {
    const a: DesignElement = { id: 'a', type: 'card', name: 'A', x: 0, y: 0, width: 200, height: 100 };
    const b: DesignElement = { id: 'b', type: 'card', name: 'B', x: 150, y: 50, width: 200, height: 100 };
    expect(checkArtboardLayout(board([a, b])).some((p) => p.kind === 'overlap')).toBe(true);
    expect(checkArtboardLayout(board([a, { ...b, allowOverlap: true }]))).toEqual([]);
  });

  it('compares children in their parent space, not across parents', () => {
    const f1: DesignElement = { id: 'f1', type: 'frame', name: 'F1', x: 0, y: 0, width: 190, height: 100 };
    const f2: DesignElement = { id: 'f2', type: 'frame', name: 'F2', x: 200, y: 0, width: 190, height: 100 };
    const t1 = text('t1', { parentId: 'f1', x: 10, y: 10, width: 150 });
    const t2 = text('t2', { parentId: 'f2', x: 10, y: 10, width: 150 });
    expect(checkArtboardLayout(board([f1, f2, t1, t2]))).toEqual([]);
  });

  it('flags text that leaves the artboard and a button label that does not fit', () => {
    const problems = checkArtboardLayout(
      board([
        text('far', { x: 300, width: 200 }),
        { id: 'btn', type: 'button', name: 'Save', x: 0, y: 200, width: 60, height: 40, text: 'Save all changes now' },
      ]),
    );
    expect(problems.map((p) => p.kind)).toEqual(expect.arrayContaining(['out-of-bounds', 'text-clipped']));
  });

  it('warns about tiny and touching text', () => {
    const problems = checkArtboardLayout(
      board([
        text('a', { y: 0, height: 20, fontSize: 8, text: 'tiny' }),
        text('b', { y: 21, height: 20, text: 'next' }),
      ]),
    );
    expect(problems.map((p) => p.kind)).toEqual(expect.arrayContaining(['tiny-text', 'tight-spacing']));
  });
});

describe('cross-parent and padded boxes', () => {
  it('finds a text collision between layers that live in different frames', () => {
    const card: DesignElement = { id: 'card', type: 'frame', name: 'Card', x: 10, y: 400, width: 370, height: 200 };
    const label = text('q', { parentId: 'card', x: 20, y: 150, width: 180, height: 22, text: "Don't have an account?" });
    const link = text('link', { x: 120, y: 553, width: 80, height: 22, fontWeight: 700, text: 'Sign Up' });
    const problems = checkArtboardLayout(board([card, label, link]));
    expect(problems.some((p) => p.kind === 'overlap' && p.message.includes('"link"'))).toBe(true);
  });

  it('flags a tiny checkbox box whose padding makes it larger than declared', () => {
    const box: DesignElement = { id: 'cb', type: 'rectangle', name: 'Checkbox', x: 20, y: 20, width: 24, height: 24, text: '✓' };
    expect(checkArtboardLayout(board([box])).some((p) => p.kind === 'text-clipped')).toBe(true);
    expect(checkArtboardLayout(board([{ ...box, padding: 0 }]))).toEqual([]);
  });
});

describe('fitTextHeights and stackChildren', () => {
  it('grows undersized text boxes', () => {
    const { elements, adjusted } = fitTextHeights([text('t', { text: 'one two three four five six seven eight', width: 60, height: 20 })]);
    expect(adjusted).toEqual(['t']);
    expect(elements[0].height).toBeGreaterThan(20);
  });

  it('stacks children vertically with the requested gap and no overlap afterwards', () => {
    const frame: DesignElement = { id: 'p', type: 'frame', name: 'P', x: 0, y: 0, width: 390, height: 800 };
    const kids = [
      text('title', { parentId: 'p', y: 20, width: 170, height: 20, fontSize: 22, fontWeight: 700, text: "Baby Emma's Dashboard" }),
      text('sub', { parentId: 'p', y: 30, width: 200, height: 18, fontSize: 13, text: 'Subtitle' }),
    ];
    const stacked = stackChildren([frame, ...kids], 'p', { gap: 8, padding: 16 });
    const t = stacked.find((e) => e.id === 'title')!;
    const s = stacked.find((e) => e.id === 'sub')!;
    expect(t.y).toBe(16);
    expect(s.y).toBe(16 + t.height + 8);
    expect(checkArtboardLayout(board(stacked))).toEqual([]);
  });
});

describe('formatLayoutProblems', () => {
  it('says OK when clean and lists fixes otherwise', () => {
    expect(formatLayoutProblems('Home', [])).toContain('[LAYOUT OK]');
    const text1 = formatLayoutProblems('Home', [{ kind: 'overlap', severity: 'error', elementId: 'a', message: 'x collides' }]);
    expect(text1).toContain('[LAYOUT PROBLEMS]');
    expect(text1).toContain('ERROR x collides');
  });
});
