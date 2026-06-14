import JSZip from 'jszip';
import type { DesignArtboard, DesignDocument, DesignElement } from '../../types/design.js';

interface XdColor {
  mode: 'RGB';
  value: { r: number; g: number; b: number };
  alpha?: number;
}

function parseHexToXdColor(hex?: string, fallback = '#6366f1'): XdColor {
  const raw = (hex && hex !== 'none' ? hex : fallback).replace('#', '');
  if (raw.length === 6) {
    return {
      mode: 'RGB',
      value: {
        r: parseInt(raw.slice(0, 2), 16),
        g: parseInt(raw.slice(2, 4), 16),
        b: parseInt(raw.slice(4, 6), 16),
      },
      alpha: 1,
    };
  }
  return { mode: 'RGB', value: { r: 99, g: 102, b: 241 }, alpha: 1 };
}

function elementToAgcNode(el: DesignElement, allElements: DesignElement[]): Record<string, unknown> {
  const style: Record<string, unknown> = {};
  if (el.opacity !== undefined) style.opacity = el.opacity;
  if (el.fill && el.fill !== 'none') {
    style.fill = { type: 'solid', color: parseHexToXdColor(el.fill) };
  }
  if (el.stroke && el.stroke !== 'none') {
    style.stroke = {
      type: 'solid',
      color: parseHexToXdColor(el.stroke),
      width: el.strokeWidth ?? 1,
    };
  }

  const transform = {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    tx: el.x,
    ty: el.y,
  };

  if (el.type === 'frame' || el.type === 'group') {
    const children = allElements
      .filter((c) => c.parentId === el.id)
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
      .map((c) => elementToAgcNode(c, allElements));
    return {
      type: 'group',
      id: el.id,
      name: el.name ?? el.type,
      visible: el.visible !== false,
      transform,
      style,
      group: { children },
    };
  }

  if (el.type === 'text') {
    return {
      type: 'text',
      id: el.id,
      name: el.name ?? 'text',
      visible: el.visible !== false,
      transform,
      style: {
        ...style,
        fill: { type: 'solid', color: parseHexToXdColor(el.color, '#ffffff') },
        font: {
          family: el.fontFamily ?? 'Inter',
          size: el.fontSize ?? 16,
          style: String(el.fontWeight ?? 'Regular'),
        },
      },
      text: {
        rawText: el.text ?? '',
        paragraphs: [
          {
            lines: [[{ from: 0, to: (el.text ?? '').length }]],
          },
        ],
      },
    };
  }

  if (el.type === 'ellipse') {
    return {
      type: 'shape',
      id: el.id,
      name: el.name ?? 'ellipse',
      visible: el.visible !== false,
      transform,
      style,
      shape: {
        type: 'ellipse',
        cx: el.width / 2,
        cy: el.height / 2,
        rx: el.width / 2,
        ry: el.height / 2,
      },
    };
  }

  if (el.type === 'line' || el.type === 'divider') {
    return {
      type: 'shape',
      id: el.id,
      name: el.name ?? el.type,
      visible: el.visible !== false,
      transform,
      style,
      shape: {
        type: 'line',
        x1: 0,
        y1: 0,
        x2: el.width,
        y2: el.height,
      },
    };
  }

  return {
    type: 'shape',
    id: el.id,
    name: el.name ?? el.type,
    visible: el.visible !== false,
    transform,
    style,
    shape: {
      type: 'rect',
      x: 0,
      y: 0,
      width: el.width,
      height: el.height,
      ...(el.borderRadius ? { r: [el.borderRadius, el.borderRadius, el.borderRadius, el.borderRadius] } : {}),
    },
  };
}

function buildArtboardAgc(artboard: DesignArtboard): Record<string, unknown> {
  const roots = [...artboard.elements]
    .filter((el) => !el.parentId)
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

  return {
    version: '2.0.0',
    children: [
      {
        type: 'artboard',
        id: artboard.id,
        name: artboard.name,
        style: {
          fill: { type: 'solid', color: parseHexToXdColor(artboard.background, '#0f0f12') },
        },
        artboard: {
          children: roots.map((el) => elementToAgcNode(el, artboard.elements)),
          ref: artboard.id,
        },
      },
    ],
  };
}

/**
 * Export a DesignDocument as an Adobe XD DCX/UCF archive (.xd).
 * Includes mimetype (STORE), manifest, per-artboard graphicContent.agc,
 * pasteboard AGC, interactions.json, and SVG resources.
 */
export async function buildXdArchive(
  doc: DesignDocument,
  artboardToSvg: (ab: DesignArtboard) => string,
  fileId: string,
): Promise<Buffer> {
  const zip = new JSZip();

  // DCX/UCF requires mimetype as the first uncompressed entry
  zip.file('mimetype', 'application/vnd.adobe.sparkler.project+dcxucf', { compression: 'STORE' });

  const artboardEntries = doc.artboards.map((ab, i) => ({
    id: ab.id,
    name: ab.name,
    path: `artwork/artboard-${ab.id}`,
    bounds: { x: i * (ab.width + 100), y: 0, width: ab.width, height: ab.height },
  }));

  const manifest = {
    version: '40.1.0',
    id: fileId,
    name: doc.name,
    state: 'active',
    components: artboardEntries.map((entry) => ({
      id: entry.id,
      name: entry.name,
      path: `${entry.path}/graphics/graphicContent.agc`,
      type: 'application/vnd.adobe.agc+json',
      bounds: entry.bounds,
    })),
    children: [
      { name: 'artwork', path: 'artwork' },
      { name: 'interactions', path: 'interactions/interactions.json' },
      { name: 'resources', path: 'resources' },
    ],
    resources: doc.artboards.map((_, i) => `resources/graphics/artboard-${i}.svg`),
    created: new Date().toISOString(),
    generator: 'FlexCrew Design',
  };

  zip.file('manifest', JSON.stringify(manifest, null, 2));
  zip.file('artwork/pasteboard/graphics/graphicContent.agc', JSON.stringify({ version: '2.0.0', children: [] }, null, 2));
  zip.file('interactions/interactions.json', JSON.stringify({ version: '1.0.0', interactions: {} }, null, 2));

  for (let i = 0; i < doc.artboards.length; i++) {
    const ab = doc.artboards[i];
    zip.file(`artwork/artboard-${ab.id}/graphics/graphicContent.agc`, JSON.stringify(buildArtboardAgc(ab), null, 2));
    zip.file(`resources/graphics/artboard-${i}.svg`, artboardToSvg(ab));
  }

  zip.file('metadata/creator', JSON.stringify({ name: 'FlexCrew', version: '0.1.0' }));

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
