import mermaid from 'mermaid';
import {
  buildMermaidInitConfig,
  computeRasterExportPlan,
  prepareStandaloneSvg,
  type SvgBox,
  type SvgExportBounds,
} from '@flexcrew/core/services/diagram/svgExportUtils.js';
import type { DiagramDirection, DiagramLook, DiagramTheme } from '@flexcrew/core/types/diagram.js';
import { parseSafeSvgElement } from '../utils/svgSanitize.js';

let renderQueue: Promise<unknown> = Promise.resolve();
let renderSeq = 0;

export interface MermaidRenderErrorInfo {
  message: string;
  line?: number;
}

export interface ClickedDiagramNode {
  id: string;
  label: string;
  line?: number;
}

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = renderQueue.then(fn, fn);
  renderQueue = next.catch(() => {});
  return next;
}

function convertForeignObjectsToSvgText(svgEl: SVGSVGElement): void {
  const foreignObjects = Array.from(svgEl.querySelectorAll('foreignObject'));
  for (const fo of foreignObjects) {
    const rawText = (fo.textContent ?? '').replace(/\s+/g, ' ').trim();
    const x = Number.parseFloat(fo.getAttribute('x') || '0') || 0;
    const y = Number.parseFloat(fo.getAttribute('y') || '0') || 0;
    const width = Number.parseFloat(fo.getAttribute('width') || '120') || 120;
    const height = Number.parseFloat(fo.getAttribute('height') || '24') || 24;
    const labelTarget = fo.querySelector('span, p, div') ?? fo;
    const color =
      (typeof window !== 'undefined' ? window.getComputedStyle(labelTarget).color : '') ||
      '#f4f4f5';

    const textEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    textEl.setAttribute('x', String(x + width / 2));
    textEl.setAttribute('y', String(y + height / 2));
    textEl.setAttribute('text-anchor', 'middle');
    textEl.setAttribute('dominant-baseline', 'central');
    textEl.setAttribute('fill', color);
    textEl.setAttribute('font-size', '14px');
    textEl.setAttribute('font-family', 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
    textEl.textContent = rawText;
    fo.parentNode?.replaceChild(textEl, fo);
  }
}

function measureRenderedSvg(svgMarkup: string): {
  svg: string;
  bbox: SvgBox | null;
  contentRect: { width: number; height: number } | null;
} {
  if (typeof document === 'undefined' || !document.body) {
    return { svg: svgMarkup, bbox: null, contentRect: null };
  }
  const host = document.createElement('div');
  host.style.cssText =
    'position:fixed;left:-99999px;top:-99999px;width:4096px;height:4096px;visibility:hidden;pointer-events:none;overflow:visible;';
  const safeSvg = parseSafeSvgElement(svgMarkup, document);
  if (!safeSvg) return { svg: svgMarkup, bbox: null, contentRect: null };
  host.appendChild(safeSvg);
  document.body.appendChild(host);
  try {
    const svgEl = host.querySelector('svg');
    if (!svgEl) return { svg: svgMarkup, bbox: null, contentRect: null };
    convertForeignObjectsToSvgText(svgEl);
    svgEl.removeAttribute('style');
    const vb = svgEl.getAttribute('viewBox');
    if (vb) {
      const parts = vb.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        svgEl.setAttribute('width', String(Math.ceil(parts[2])));
        svgEl.setAttribute('height', String(Math.ceil(parts[3])));
      }
    }
    let bbox: SvgBox | null = null;
    try {
      const b = svgEl.getBBox();
      if (b && Number.isFinite(b.width) && Number.isFinite(b.height) && b.width > 0 && b.height > 0) {
        bbox = { x: b.x, y: b.y, width: b.width, height: b.height };
      }
    } catch {}
    let contentRect: { width: number; height: number } | null = null;
    const svgRect = svgEl.getBoundingClientRect();
    if (svgRect && svgRect.width > 0 && svgRect.height > 0) {
      let minLeft = 0;
      let minTop = 0;
      let maxRight = svgRect.width;
      let maxBottom = svgRect.height;
      const nodes = svgEl.querySelectorAll('.node, .cluster, .edgeLabel, foreignObject, text');
      for (const el of nodes) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          minLeft = Math.min(minLeft, r.left - svgRect.left);
          minTop = Math.min(minTop, r.top - svgRect.top);
          maxRight = Math.max(maxRight, r.right - svgRect.left);
          maxBottom = Math.max(maxBottom, r.bottom - svgRect.top);
        }
      }
      contentRect = {
        width: Math.ceil(maxRight - minLeft),
        height: Math.ceil(maxBottom - minTop),
      };
    }
    return { svg: host.innerHTML, bbox, contentRect };
  } finally {
    host.remove();
  }
}

export function renderMermaidSvg(
  source: string,
  theme: DiagramTheme = 'dark',
  look: DiagramLook = 'classic',
): Promise<{ svg: string }> {
  return runSerialized(async () => {
    mermaid.initialize(buildMermaidInitConfig(theme, look, true));

    await mermaid.parse(source);
    const id = `flexcrew-mermaid-${++renderSeq}`;
    const result = await mermaid.render(id, source);
    return { svg: result.svg };
  });
}

export function exportStandaloneSvg(
  source: string,
  theme: DiagramTheme = 'dark',
  look: DiagramLook = 'classic',
  background?: string,
): Promise<{ svg: string; bounds: SvgExportBounds; background: string }> {
  return runSerialized(async () => {
    mermaid.initialize(buildMermaidInitConfig(theme, look, false));
    await mermaid.parse(source);
    const id = `flexcrew-mermaid-export-${++renderSeq}`;
    const result = await mermaid.render(id, source);
    const measured = measureRenderedSvg(result.svg);
    return prepareStandaloneSvg(measured.svg, {
      theme,
      background,
      format: 'svg',
      bbox: measured.bbox,
      contentRect: measured.contentRect,
      padding: 28,
    });
  });
}

export async function exportDiagramPngInRenderer(
  source: string,
  theme: DiagramTheme = 'dark',
  look: DiagramLook = 'classic',
  scale = 2,
  background?: string,
): Promise<{ dataUrl: string; blob: Blob; svg: string }> {
  const standalone = await exportStandaloneSvg(source, theme, look, background);
  const plan = computeRasterExportPlan(standalone.bounds, scale, 4096);
  const canvas = document.createElement('canvas');
  canvas.width = plan.canvasWidth;
  canvas.height = plan.canvasHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for PNG export.');
  }
  if (standalone.background !== 'transparent') {
    ctx.fillStyle = standalone.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load Mermaid SVG into image rasterizer.'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standalone.svg)}`;
  });

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('Canvas failed to encode PNG blob.'));
    }, 'image/png');
  });

  return { dataUrl, blob, svg: standalone.svg };
}

export function parseMermaidError(error: unknown): MermaidRenderErrorInfo {
  const raw = error instanceof Error ? error.message : String(error);
  const hashLine =
    error && typeof error === 'object' && 'hash' in error && typeof (error as { hash?: { line?: number } }).hash?.line === 'number'
      ? (error as { hash: { line: number } }).hash.line + 1
      : undefined;
  const lineMatch = /\bline\s+(\d+)\b/i.exec(raw);
  const line = hashLine ?? (lineMatch ? Number(lineMatch[1]) : undefined);
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  return {
    message: cleaned || 'Invalid Mermaid syntax',
    ...(line && Number.isFinite(line) ? { line } : {}),
  };
}

export function flipMermaidDirection(source: string, direction: DiagramDirection): string {
  const lines = source.split(/\r?\n/);
  let inDirective = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (inDirective) {
      if (trimmed.includes('}%%')) inDirective = false;
      continue;
    }
    if (trimmed.startsWith('%%{')) {
      if (!trimmed.includes('}%%')) inDirective = true;
      continue;
    }
    if (trimmed.startsWith('%%')) continue;

    const match = /^(\s*)(flowchart|graph)(?:\s+(TD|TB|LR|RL|BT))?(.*)$/i.exec(lines[i]);
    if (match) {
      const [, indent, keyword, , rest] = match;
      lines[i] = `${indent}${keyword} ${direction}${rest ?? ''}`;
      return lines.join('\n');
    }
    break;
  }
  return source;
}

function cleanNodeId(rawId: string): string {
  // Mermaid generates IDs like "flowchart-apiGw-12" or "entity-User-0"
  const parts = rawId.split('-');
  if (parts.length >= 3 && (parts[0] === 'flowchart' || parts[0] === 'entity' || parts[0] === 'state')) {
    return parts.slice(1, -1).join('-');
  }
  return rawId;
}

const IDENT_CHAR_RE = /[a-zA-Z0-9_]/;

function hasExactTokenMatch(line: string, needle: string): boolean {
  let start = 0;
  while (start <= line.length - needle.length) {
    const idx = line.indexOf(needle, start);
    if (idx === -1) return false;
    const beforeOk = idx === 0 || !IDENT_CHAR_RE.test(line[idx - 1]);
    const afterIdx = idx + needle.length;
    const afterOk = afterIdx === line.length || !IDENT_CHAR_RE.test(line[afterIdx]);
    if (beforeOk && afterOk) return true;
    start = idx + 1;
  }
  return false;
}

function findNodeLine(source: string, id: string, label: string): number | undefined {
  const lines = source.split(/\r?\n/);
  const needles = [id, label].filter((s) => s && s.length >= 2);
  for (const needle of needles) {
    for (let i = 0; i < lines.length; i++) {
      if (hasExactTokenMatch(lines[i], needle)) return i + 1;
    }
  }
  return undefined;
}

export function extractClickedNodeInfo(
  target: EventTarget | null,
  source: string,
): ClickedDiagramNode | null {
  if (!(target instanceof Element)) return null;
  const specificNode = target.closest(
    'g.node, g.actor, g.er.entityBox, g.classGroup, g.statediagram-state, g[data-id]',
  );
  const clusterLabel = target.closest('g.cluster .cluster-label');
  const nodeEl = specificNode ?? clusterLabel?.closest('g.cluster') ?? null;
  if (!nodeEl) return null;

  const rawId = nodeEl.getAttribute('data-id') || nodeEl.getAttribute('id') || '';
  const id = cleanNodeId(rawId).trim();
  const label = (nodeEl.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (!id && !label) return null;

  return {
    id: id || label,
    label: label || id,
    line: findNodeLine(source, id, label),
  };
}
