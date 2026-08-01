import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareRasters, describeComparison, type Raster } from '../../../src/services/design/designCompare.js';
import { listHandoffPackages, parseRoutes, readRoutes, rememberRoute, routePathOf } from '../../../src/services/design/designRoutes.js';
import { buildArtboardHtml } from '../../../src/services/design/designHtml.js';
import { createEmptyDesignDocument } from '../../../src/types/design.js';

function raster(width: number, height: number, color: [number, number, number]): Raster {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([...color, 255], i * 4);
  return { width, height, data };
}
function paint(image: Raster, x0: number, y0: number, w: number, h: number, color: [number, number, number]) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) (image.data as Uint8Array).set([...color, 255], (y * image.width + x) * 4);
}

describe('compareRasters', () => {
  it('finds nothing in identical pictures and ignores noise below the tolerance', () => {
    const a = raster(64, 64, [10, 20, 30]);
    const b = raster(64, 64, [12, 21, 33]);
    const result = compareRasters(a, b);
    expect(result).toMatchObject({ differing: 0, regions: [], moreRegions: 0 });
    expect(describeComparison(result)).toContain('match');
  });

  it('reports a changed block as one region with both colours, and separate blocks apart, largest first', () => {
    const design = raster(128, 96, [255, 255, 255]);
    const build = raster(128, 96, [255, 255, 255]);
    paint(build, 16, 16, 48, 32, [255, 0, 0]);
    paint(build, 96, 64, 16, 16, [0, 0, 255]);
    const result = compareRasters(design, build);
    expect(result.regions).toHaveLength(2);
    expect(result.regions[0]).toMatchObject({ x: 16, y: 16, width: 48, height: 32, designColor: '#ffffff', buildColor: '#ff0000' });
    expect(result.regions[1]).toMatchObject({ x: 96, y: 64, buildColor: '#0000ff' });
    expect(result.differing).toBeGreaterThan(0.1);
    expect(describeComparison(result)).toMatch(/not a verdict/);
  });

  it('lists at most the asked number of regions and says how many more there are', () => {
    const design = raster(160, 16, [0, 0, 0]);
    const build = raster(160, 16, [0, 0, 0]);
    for (let i = 0; i < 5; i++) paint(build, i * 32, 0, 16, 16, [255, 255, 255]);
    const result = compareRasters(design, build, { maxRegions: 3 });
    expect(result.regions).toHaveLength(3);
    expect(result.moreRegions).toBe(2);
  });

  it('refuses images of different sizes and broken rasters', () => {
    expect(() => compareRasters(raster(8, 8, [0, 0, 0]), raster(8, 9, [0, 0, 0]))).toThrow(/same size/);
    expect(() => compareRasters({ width: 8, height: 8, data: new Uint8Array(3) }, raster(8, 8, [0, 0, 0]))).toThrow(/valid/);
  });
});

describe('design routes', () => {
  it('keeps only paths, bounded, and remembers a screen once', () => {
    expect(routePathOf('http://localhost:5173/pricing?plan=pro')).toBe('/pricing?plan=pro');
    expect(routePathOf('ftp://x/y')).toBeNull();
    expect(routePathOf('nonsense')).toBeNull();
    expect(parseRoutes('{"Home":"/","Bad":"http://evil","N":5}')).toEqual({ Home: '/' });
    expect(parseRoutes('not json')).toEqual({});
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'routes-'));
    expect(readRoutes(dir)).toEqual({});
    rememberRoute(dir, 'Home', '/');
    rememberRoute(dir, 'Pricing', '/pricing');
    expect(readRoutes(dir)).toEqual({ Home: '/', Pricing: '/pricing' });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('lists packages that have a design, newest first', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-'));
    for (const [name, age] of [['old', 1000], ['new', 0], ['empty', 0]] as const) {
      const dir = path.join(root, '.flexcrew', 'design-handoff', name);
      fs.mkdirSync(dir, { recursive: true });
      if (name !== 'empty') {
        const file = path.join(dir, 'design.json');
        fs.writeFileSync(file, '{}');
        const when = new Date(Date.now() - age * 1000);
        fs.utimesSync(file, when, when);
      }
    }
    expect(listHandoffPackages(root).map(ref => ref.name)).toEqual(['new', 'old']);
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe('artboard page', () => {
  it('is one screen at its size without the prototype bar or motion', () => {
    const doc = createEmptyDesignDocument('x');
    const html = buildArtboardHtml(doc, doc.artboards[0]!.id);
    expect(html).toContain('data-screen');
    expect(html).not.toContain('id="bar"');
    expect(html).toContain('animation:none!important');
    expect(() => buildArtboardHtml(doc, 'missing')).toThrow(/no such screen/);
  });
});
