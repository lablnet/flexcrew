import * as fs from 'fs';
import * as path from 'path';
import type {
  DiagramDocument,
  DiagramExportFormat,
  DiagramLook,
  DiagramPage,
  DiagramTheme,
} from '../../types/diagram.js';
import { DiagramStore } from './diagramStore.js';

export interface DiagramRenderRequest {
  source: string;
  format: 'svg' | 'png' | 'pdf';
  theme?: DiagramTheme;
  look?: DiagramLook;
  background?: string;
  scale?: number;
}

export type DiagramRenderBridge = (request: DiagramRenderRequest) => Promise<Buffer>;

let activeBridge: DiagramRenderBridge | null = null;

/** Register a host/browser rendering bridge (used by Electron Desktop for SVG/PNG/PDF). */
export function setDiagramRenderBridge(bridge: DiagramRenderBridge | null): void {
  activeBridge = bridge;
}

export function getDiagramRenderBridge(): DiagramRenderBridge | null {
  return activeBridge;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Pure-Node SVG fallback when no DOM/browser render bridge is attached (e.g. CLI/unit tests). */
export function buildFallbackSvg(page: DiagramPage, background?: string): string {
  const lines = page.source.split(/\r?\n/);
  const width = Math.max(640, Math.min(1400, 120 + Math.max(...lines.map((l) => l.length), 24) * 8));
  const lineHeight = 20;
  const height = Math.max(240, 110 + lines.length * lineHeight);
  const isLight = page.theme === 'default' || page.theme === 'neutral';
  const bg = background && background !== 'transparent' ? background : isLight ? '#ffffff' : '#0f1016';
  const fg = isLight ? '#18181b' : '#e4e4e7';
  const muted = isLight ? '#52525b' : '#a1a1aa';
  const accent = '#6366f1';

  const textLines = lines
    .map(
      (line, idx) =>
        `<text x="32" y="${88 + idx * lineHeight}" fill="${fg}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" xml:space="preserve">${escapeXml(line)}</text>`,
    )
    .join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" rx="12" fill="${escapeXml(bg)}"/>
  <rect x="16" y="16" width="${width - 32}" height="${height - 32}" rx="10" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="1.5"/>
  <text x="32" y="46" fill="${accent}" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="700">${escapeXml(page.name)} (${escapeXml(page.diagramType)})</text>
  <text x="${width - 32}" y="46" text-anchor="end" fill="${muted}" font-family="Inter, system-ui, sans-serif" font-size="11">Mermaid Source Export</text>
  <line x1="32" y1="58" x2="${width - 32}" y2="58" stroke="${accent}" stroke-opacity="0.2" stroke-width="1"/>
  ${textLines}
</svg>`;
}

export async function exportDiagramPage(
  page: DiagramPage,
  format: DiagramExportFormat,
  options?: { background?: string; scale?: number },
): Promise<Buffer> {
  if (!page.source || !page.source.trim()) {
    throw new Error(`Diagram page "${page.name}" is empty.`);
  }

  if (format === 'mmd') {
    return Buffer.from(`${page.source.trim()}\n`, 'utf-8');
  }

  if (activeBridge) {
    return activeBridge({
      source: page.source,
      format,
      theme: page.theme,
      look: page.look,
      background: options?.background,
      scale: options?.scale ?? 2,
    });
  }

  if (format === 'svg') {
    return Buffer.from(buildFallbackSvg(page, options?.background), 'utf-8');
  }

  throw new Error(
    `Cannot render ${format.toUpperCase()} without a desktop diagram renderer bridge. Run in FlexCrew Desktop or export SVG/MMD.`,
  );
}

export async function writeDiagramExport(
  doc: DiagramDocument,
  format: DiagramExportFormat,
  outputDir: string,
  options?: { pageId?: string; basename?: string; background?: string; scale?: number },
): Promise<string> {
  const page = DiagramStore.getPage(doc, options?.pageId);
  const rawName = options?.basename ?? `${doc.name}-${page.name}`;
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^_+|_+$/g, '') || 'diagram';
  const outDir = path.join(outputDir, 'exports');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  const outPath = path.join(outDir, `${safeName}.${format}`);
  const buffer = await exportDiagramPage(page, format, {
    background: options?.background,
    scale: options?.scale,
  });
  fs.writeFileSync(outPath, buffer);
  return outPath;
}
