import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DesignCanvasStore } from '../../../src/services/design/designCanvasStore.js';
import { UpdateDesignCanvasTool } from '../../../src/tools/design/updateCanvas.js';

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'design-tool-'));
  DesignCanvasStore.setContext(root, 'design-test');
});
afterEach(() => {
  DesignCanvasStore.clearContext();
  fs.rmSync(root, { recursive: true, force: true });
});

const run = (args: Record<string, unknown>) =>
  (new UpdateDesignCanvasTool() as unknown as { _call(a: unknown): Promise<string> })._call({ elements: [], remove_element_ids: [], auto_layout: [], ...args });

const title = { id: 'title', type: 'text', name: 'Title', x: 20, y: 20, width: 150, height: 28, fontSize: 22, fontWeight: 700, text: "Baby Emma's Dashboard" };
const subtitle = { id: 'sub', type: 'text', name: 'Subtitle', x: 20, y: 52, width: 250, height: 20, fontSize: 13, text: 'Good morning, Sarah' };

describe('update_design_canvas layout feedback', () => {
  it('returns concrete overlap problems and grows the wrapped title', async () => {
    const result = await run({ artboard_width: 390, artboard_height: 844, elements: [title, subtitle] });
    expect(result).toContain('[LAYOUT PROBLEMS]');
    expect(result).toContain('Grew 1 text box');
    expect(result).toContain('overlaps "Subtitle"');
    expect(DesignCanvasStore.load().artboards[0].elements.find((e) => e.id === 'title')!.height).toBeGreaterThan(28);
  });

  it('reports a clean layout once auto_layout stacks the siblings', async () => {
    await run({ artboard_width: 390, artboard_height: 844, elements: [{ id: 'page', type: 'frame', name: 'Page', x: 0, y: 0, width: 390, height: 844 }, { ...title, parentId: 'page' }, { ...subtitle, parentId: 'page' }] });
    const result = await run({ auto_layout: [{ parent_id: 'page', direction: 'vertical', gap: 8, padding: 20 }] });
    expect(result).toContain('[LAYOUT OK]');
  });

  it('stores prototype links, animation and the start artboard', async () => {
    await run({ add_artboard: { id: 'feed', name: 'Feed', width: 390, height: 844, background: '#fff' }, start_artboard_id: 'feed' });
    await run({ elements: [{ id: 'cta', type: 'button', name: 'CTA', x: 10, y: 10, width: 120, height: 44, text: 'Go', animation: { preset: 'pop' }, interactions: [{ trigger: 'click', action: 'back' }] }] });
    const doc = DesignCanvasStore.load();
    expect(doc.startArtboardId).toBe('feed');
    expect(doc.artboards[0].elements[0]).toMatchObject({ animation: { preset: 'pop' }, interactions: [{ action: 'back' }] });
  });
});

describe('artboard hygiene and find_design_overlaps', () => {
  it('drops the empty starter artboard when the first screens are added', async () => {
    const starter = DesignCanvasStore.load().artboards[0].id;
    const result = await run({
      add_artboard: { id: 'home', name: 'Home', width: 390, height: 844, background: '#fff' },
      elements: [{ id: 'cta', type: 'button', name: 'CTA', x: 10, y: 10, width: 120, height: 44, text: 'Go' }],
    });
    const doc = DesignCanvasStore.load();
    expect(doc.artboards.map((a) => a.id)).toEqual(['home']);
    expect(doc.artboards.some((a) => a.id === starter)).toBe(false);
    expect(doc.artboards[0].elements).toHaveLength(1);
    expect(result).toContain('Removed empty artboard');
  });

  it('keeps a freshly added artboard until it is filled, and honours remove_artboard_ids', async () => {
    await run({ add_artboard: { id: 'a', name: 'A', width: 390, height: 844, background: '#fff' }, elements: [{ id: 'x', type: 'button', name: 'X', x: 0, y: 0, width: 100, height: 44, text: 'x' }] });
    await run({ add_artboard: { id: 'b', name: 'B', width: 390, height: 844, background: '#fff' } });
    expect(DesignCanvasStore.load().artboards.map((a) => a.id)).toEqual(['a', 'b']);
    await run({ artboard_id: 'a', remove_artboard_ids: ['b'] });
    expect(DesignCanvasStore.load().artboards.map((a) => a.id)).toEqual(['a']);
  });

  it('find_design_overlaps lists problems with coordinates, then reports OK once fixed', async () => {
    const { FindDesignOverlapsTool } = await import('../../../src/tools/design/findOverlaps.js');
    const find = () => (new FindDesignOverlapsTool() as unknown as { _call(a: unknown): Promise<string> })._call({});
    await run({
      add_artboard: { id: 'login', name: 'Login', width: 390, height: 844, background: '#fff' },
      elements: [
        { id: 'q', type: 'text', name: 'Question', x: 40, y: 700, width: 200, height: 22, fontSize: 16, text: "Don't have an account?" },
        { id: 's', type: 'text', name: 'Sign Up', x: 120, y: 702, width: 80, height: 22, fontSize: 16, fontWeight: 700, text: 'Sign Up' },
      ],
    });
    const bad = await find();
    expect(bad).toContain('layout errors');
    expect(bad).toContain('"Question" overlaps "Sign Up"');
    await run({ artboard_id: 'login', elements: [{ id: 's', type: 'text', name: 'Sign Up', x: 40, y: 740, width: 80, height: 22, fontSize: 16, fontWeight: 700, text: 'Sign Up' }] });
    expect(await find()).toContain('[OK] No layout errors');
  });
});
