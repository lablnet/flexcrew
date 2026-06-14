import * as zlib from 'zlib';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { exportDesignDocument } from '../../../src/services/design/designExport.js';
import type { DesignDocument } from '../../../src/types/design.js';

const sampleDoc: DesignDocument = {
  version: 1,
  name: 'Landing Page',
  updatedAt: '2026-11-17T00:00:00.000Z',
  artboards: [
    {
      id: 'ab-1',
      name: 'Desktop',
      width: 1440,
      height: 900,
      background: '#0f0f12',
      elements: [
        {
          id: 'frame-1',
          type: 'frame',
          name: 'Hero',
          x: 40,
          y: 40,
          width: 600,
          height: 300,
          fill: '#18181b',
          borderRadius: 12,
        },
        {
          id: 'title-1',
          type: 'text',
          name: 'Headline',
          parentId: 'frame-1',
          x: 24,
          y: 24,
          width: 400,
          height: 48,
          text: 'Hello FlexCrew',
          fontSize: 32,
          color: '#ffffff',
        },
        {
          id: 'badge-1',
          type: 'ellipse',
          x: 700,
          y: 80,
          width: 48,
          height: 48,
          fill: '#6366f1',
        },
      ],
    },
  ],
};

describe('designExport', () => {
  it('exports .fig with fig-kiwi binary canvas.fig inside ZIP', async () => {
    const buffer = await exportDesignDocument(sampleDoc, 'fig');
    const zip = await JSZip.loadAsync(buffer);

    const canvasEntry = zip.file('canvas.fig');
    expect(canvasEntry).not.toBeNull();
    const canvas = Buffer.from(await canvasEntry!.async('uint8array'));

    expect(canvas.subarray(0, 8).toString('ascii')).toBe('fig-kiwi');
    expect(canvas.readUInt32LE(8)).toBe(22);

    const schemaLen = canvas.readUInt32LE(12);
    const schemaCompressed = canvas.subarray(16, 16 + schemaLen);
    const schemaRaw = zlib.inflateRawSync(schemaCompressed);
    expect(schemaRaw.toString('utf8')).toContain('NodeChange');

    const dataOffset = 16 + schemaLen;
    const dataLen = canvas.readUInt32LE(dataOffset);
    const dataCompressed = canvas.subarray(dataOffset + 4, dataOffset + 4 + dataLen);
    const dataRaw = zlib.inflateRawSync(dataCompressed);
    expect(dataRaw.toString('utf8')).toContain('Hello FlexCrew');

    const meta = JSON.parse(await zip.file('meta.json')!.async('string'));
    expect(meta.format).toBe('fig-kiwi');
    expect(zip.file('artboards/artboard-0.svg')).not.toBeNull();
  });

  it('exports .xd as a DCX/UCF archive with graphicContent.agc', async () => {
    const buffer = await exportDesignDocument(sampleDoc, 'xd');
    const zip = await JSZip.loadAsync(buffer);

    expect(await zip.file('mimetype')!.async('string')).toBe(
      'application/vnd.adobe.sparkler.project+dcxucf'
    );

    const manifest = JSON.parse(await zip.file('manifest')!.async('string'));
    expect(manifest.name).toBe('Landing Page');
    expect(manifest.components[0].path).toBe('artwork/artboard-ab-1/graphics/graphicContent.agc');

    const agc = JSON.parse(
      await zip.file('artwork/artboard-ab-1/graphics/graphicContent.agc')!.async('string')
    );
    expect(agc.version).toBe('2.0.0');
    expect(agc.children[0].type).toBe('artboard');
    expect(agc.children[0].artboard.children).toHaveLength(2);
    expect(agc.children[0].artboard.children[0].group.children[0].text.rawText).toBe('Hello FlexCrew');

    expect(zip.file('interactions/interactions.json')).not.toBeNull();
    expect(zip.file('artwork/pasteboard/graphics/graphicContent.agc')).not.toBeNull();
    expect(zip.file('resources/graphics/artboard-0.svg')).not.toBeNull();
  });

  it('exports .svg with artboard SVG markup', async () => {
    const buffer = await exportDesignDocument(sampleDoc, 'svg');
    const svg = buffer.toString('utf8');
    expect(svg).toContain('<svg');
    expect(svg).toContain('Hello FlexCrew');
  });
});
