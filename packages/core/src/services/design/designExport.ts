import * as fs from 'fs';
import * as path from 'path';
import JSZip from 'jszip';
import type { DesignArtboard, DesignDocument, DesignElement, DesignExportFormat } from '../../types/design.js';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Resolve absolute x/y of an element by walking up the parent chain. */
function resolveAbsolute(el: DesignElement, allElements: DesignElement[]): { x: number; y: number } {
  if (!el.parentId) return { x: el.x, y: el.y };
  const parent = allElements.find((e) => e.id === el.parentId);
  if (!parent) return { x: el.x, y: el.y };
  const parentAbs = resolveAbsolute(parent, allElements);
  return { x: parentAbs.x + el.x, y: parentAbs.y + el.y };
}

function elementToSvg(el: DesignElement, allElements: DesignElement[]): string {
  const abs = resolveAbsolute(el, allElements);
  const { x, y } = abs;
  const transform = el.rotation ? ` transform="rotate(${el.rotation} ${x + el.width / 2} ${y + el.height / 2})"` : '';
  const opacity = el.opacity !== undefined ? ` opacity="${el.opacity}"` : '';

  if (el.type === 'frame' || el.type === 'group') {
    const clip = el.type === 'frame' && el.clipContent !== false;
    const clipId = clip ? `clip-${el.id}` : null;
    const children = allElements
      .filter((c) => c.parentId === el.id)
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
      .map((c) => elementToSvg(c, allElements))
      .join('\n    ');
    const clipDef = clipId
      ? `<clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${el.width}" height="${el.height}"/></clipPath>`
      : '';
    const clipAttr = clipId ? ` clip-path="url(#${clipId})"` : '';
    const bg = el.fill ? `<rect x="${x}" y="${y}" width="${el.width}" height="${el.height}" fill="${el.fill}" rx="${el.borderRadius ?? 0}"${opacity}/>` : '';
    return `${clipDef}\n  <g${clipAttr}${transform}>\n    ${bg}\n    ${children}\n  </g>`;
  }

  switch (el.type) {
    case 'ellipse':
      return `<ellipse cx="${x + el.width / 2}" cy="${y + el.height / 2}" rx="${el.width / 2}" ry="${el.height / 2}" fill="${el.fill ?? 'none'}" stroke="${el.stroke ?? 'none'}" stroke-width="${el.strokeWidth ?? 0}"${opacity}${transform}/>`;
    case 'text':
      return `<text x="${x}" y="${y + (el.fontSize ?? 16)}" fill="${el.color ?? '#ffffff'}" font-size="${el.fontSize ?? 16}" font-weight="${el.fontWeight ?? 400}" font-family="${el.fontFamily ?? 'Inter, system-ui, sans-serif'}" text-anchor="${el.textAlign === 'center' ? 'middle' : el.textAlign === 'right' ? 'end' : 'start'}"${opacity}${transform}>${escapeXml(el.text ?? '')}</text>`;
    case 'line':
    case 'divider':
      return `<line x1="${x}" y1="${y}" x2="${x + el.width}" y2="${y + el.height}" stroke="${el.stroke ?? el.color ?? '#ffffff'}" stroke-width="${el.strokeWidth ?? 1}"${opacity}${transform}/>`;
    case 'image':
      if (el.imageSrc) {
        return `<image href="${escapeXml(el.imageSrc)}" x="${x}" y="${y}" width="${el.width}" height="${el.height}"${opacity}${transform}/>`;
      }
      return `<rect x="${x}" y="${y}" width="${el.width}" height="${el.height}" fill="${el.fill ?? '#1e1e24'}" rx="${el.borderRadius ?? 8}"${opacity}${transform}/>`;
    default:
      return `<rect x="${x}" y="${y}" width="${el.width}" height="${el.height}" fill="${el.fill ?? '#6366f1'}" stroke="${el.stroke ?? 'none'}" stroke-width="${el.strokeWidth ?? 0}" rx="${el.borderRadius ?? 0}"${opacity}${transform}/>`;
  }
}

export function artboardToSvg(artboard: DesignArtboard): string {
  // Only render root elements; frame/group renderers recurse into children
  const roots = [...artboard.elements]
    .filter((el) => !el.parentId)
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  const shapes = roots.map((el) => elementToSvg(el, artboard.elements)).join('\n  ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${artboard.width}" height="${artboard.height}" viewBox="0 0 ${artboard.width} ${artboard.height}">
  <rect width="100%" height="100%" fill="${artboard.background}"/>
  ${shapes}
</svg>`;
}

function uuid(): string {
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

async function exportAsSvg(doc: DesignDocument): Promise<Buffer> {
  const parts = doc.artboards.map((ab) => artboardToSvg(ab));
  const combined = parts.join('\n\n');
  return Buffer.from(combined, 'utf-8');
}

async function exportAsXd(doc: DesignDocument): Promise<Buffer> {
  const zip = new JSZip();
  const fileId = uuid();
  const artboardIds = doc.artboards.map(() => uuid());

  const manifest = {
    version: '40.1.0',
    id: fileId,
    name: doc.name,
    children: ['artwork/pasteboard'],
    resources: doc.artboards.map((_, i) => `resources/graphics/artboard-${i}.svg`),
    created: new Date().toISOString(),
    generator: 'AgentBuild Design',
  };

  const pasteboard = {
    version: '40.1.0',
    artboards: doc.artboards.map((ab, i) => ({
      id: artboardIds[i],
      name: ab.name,
      width: ab.width,
      height: ab.height,
      background: ab.background,
      graphic: `resources/graphics/artboard-${i}.svg`,
    })),
  };

  zip.file('manifest', JSON.stringify(manifest, null, 2));
  zip.file('artwork/pasteboard', JSON.stringify(pasteboard, null, 2));

  for (let i = 0; i < doc.artboards.length; i++) {
    zip.file(`resources/graphics/artboard-${i}.svg`, artboardToSvg(doc.artboards[i]));
  }

  zip.file('metadata/creator', JSON.stringify({ name: 'AgentBuild', version: '0.1.0' }));

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function exportAsFig(doc: DesignDocument): Promise<Buffer> {
  const zip = new JSZip();
  const fileKey = uuid();

  const figDocument = {
    name: doc.name,
    type: 'DOCUMENT',
    children: doc.artboards.map((ab, i) => ({
      id: `frame-${i}`,
      name: ab.name,
      type: 'FRAME',
      absoluteBoundingBox: { x: 0, y: 0, width: ab.width, height: ab.height },
      backgroundColor: { r: 0.06, g: 0.06, b: 0.07, a: 1 },
      children: ab.elements.filter((el) => !el.parentId).map((el) => ({
        id: el.id,
        name: el.name ?? el.type,
        type: el.type === 'frame' ? 'FRAME' : el.type === 'group' ? 'GROUP' : el.type === 'text' ? 'TEXT' : el.type === 'ellipse' ? 'ELLIPSE' : 'RECTANGLE',
        absoluteBoundingBox: { x: el.x, y: el.y, width: el.width, height: el.height },
        clipsContent: el.clipContent !== false && el.type === 'frame',
        characters: el.text,
        parentId: el.parentId,
        style: el.type === 'text' ? {
          fontFamily: el.fontFamily ?? 'Inter',
          fontSize: el.fontSize ?? 16,
          fontWeight: el.fontWeight ?? 400,
          fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }],
        } : undefined,
        fills: el.fill ? [{ type: 'SOLID', color: parseColor(el.fill) }] : [],
        cornerRadius: el.borderRadius ?? 0,
        children: ab.elements.filter((c) => c.parentId === el.id).map((c) => ({
          id: c.id,
          name: c.name ?? c.type,
          type: c.type === 'text' ? 'TEXT' : c.type === 'ellipse' ? 'ELLIPSE' : 'RECTANGLE',
          relativeBoundingBox: { x: c.x, y: c.y, width: c.width, height: c.height },
          characters: c.text,
          fills: c.fill ? [{ type: 'SOLID', color: parseColor(c.fill) }] : [],
          cornerRadius: c.borderRadius ?? 0,
        })),
      })),
      exportSvg: `artboards/artboard-${i}.svg`,
    })),
  };

  zip.file('meta.json', JSON.stringify({
    file_name: doc.name,
    file_key: fileKey,
    generator: 'AgentBuild Design Export',
    format: 'fig-compatible',
    note: 'Import SVG artboards into Figma via File > Import if direct open is unsupported.',
  }, null, 2));

  zip.file('document.json', JSON.stringify(figDocument, null, 2));

  for (let i = 0; i < doc.artboards.length; i++) {
    zip.file(`artboards/artboard-${i}.svg`, artboardToSvg(doc.artboards[i]));
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function parseColor(hex: string): { r: number; g: number; b: number; a: number } {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16) / 255,
      g: parseInt(clean.slice(2, 4), 16) / 255,
      b: parseInt(clean.slice(4, 6), 16) / 255,
      a: 1,
    };
  }
  return { r: 0.4, g: 0.4, b: 0.95, a: 1 };
}

export async function exportDesignDocument(
  doc: DesignDocument,
  format: DesignExportFormat,
): Promise<Buffer> {
  if (format === 'svg') return exportAsSvg(doc);
  if (format === 'xd') return exportAsXd(doc);
  return exportAsFig(doc);
}

export async function writeDesignExport(
  doc: DesignDocument,
  format: DesignExportFormat,
  outputDir: string,
  basename?: string,
): Promise<string> {
  const ext = format === 'svg' ? 'svg' : format;
  const safeName = (basename ?? doc.name).replace(/[^a-zA-Z0-9._-]/g, '_');
  const outDir = path.join(outputDir, 'exports');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${safeName}.${ext}`);
  const buffer = await exportDesignDocument(doc, format);
  fs.writeFileSync(outPath, buffer);
  return outPath;
}