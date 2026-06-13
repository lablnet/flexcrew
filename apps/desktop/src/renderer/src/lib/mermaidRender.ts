import mermaid from 'mermaid';
import { computeSvgExportBounds, type SvgBox } from '@flexcrew/core/services/diagram/svgExportUtils.js';
import type { DiagramDirection, DiagramLook, DiagramTheme } from '@flexcrew/core/types/diagram.js';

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

const DARK_THEME_VARIABLES = {
  primaryColor: '#312e81',
  primaryTextColor: '#f4f4f5',
  primaryBorderColor: '#6366f1',
  lineColor: '#818cf8',
  secondaryColor: '#1e1b4b',
  tertiaryColor: '#18181b',
  background: '#0f1016',
  mainBkg: '#181825',
  nodeBorder: '#6366f1',
  clusterBkg: '#13131d',
  clusterBorder: '#3f3f5a',
  titleColor: '#f4f4f5',
  edgeLabelBackground: '#181825',
};

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = renderQueue.then(fn, fn);
  renderQueue = next.catch(() => {});
  return next;
}

function normalizeLiveSvgBounds(svgMarkup: string): string {
  if (typeof document === 'undefined' || !document.body) return svgMarkup;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:-99999px;visibility:hidden;pointer-events:none;';
  host.innerHTML = svgMarkup;
  document.body.appendChild(host);
  try {
    const svgEl = host.querySelector('svg');
    if (!svgEl) return svgMarkup;
    let bbox: SvgBox | null = null;
    try {
      const b = svgEl.getBBox();
      if (b && Number.isFinite(b.width) && Number.isFinite(b.height) && b.width > 0 && b.height > 0) {
        bbox = { x: b.x, y: b.y, width: b.width, height: b.height };
      }
    } catch {}
    const bounds = computeSvgExportBounds({
      viewBox: svgEl.getAttribute('viewBox'),
      widthAttr: svgEl.getAttribute('width'),
      heightAttr: svgEl.getAttribute('height'),
      bbox,
      padding: 16,
    });
    svgEl.removeAttribute('style');
    svgEl.setAttribute('viewBox', bounds.viewBox);
    svgEl.setAttribute('width', String(bounds.width));
    svgEl.setAttribute('height', String(bounds.height));
    return host.innerHTML;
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
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme,
      look,
      ...(theme === 'dark' ? { themeVariables: DARK_THEME_VARIABLES } : {}),
      flowchart: { useMaxWidth: false, htmlLabels: true, curve: 'basis' },
      sequence: { useMaxWidth: false },
      er: { useMaxWidth: false },
    });

    await mermaid.parse(source);
    const id = `flexcrew-mermaid-${++renderSeq}`;
    const result = await mermaid.render(id, source);
    return { svg: normalizeLiveSvgBounds(result.svg) };
  });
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

function findNodeLine(source: string, id: string, label: string): number | undefined {
  const lines = source.split(/\r?\n/);
  const needles = [id, label].filter((s) => s && s.length >= 2);
  for (const needle of needles) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactId = new RegExp(`(?:^|[^a-zA-Z0-9_])${escaped}(?:$|[^a-zA-Z0-9_])`);
    for (let i = 0; i < lines.length; i++) {
      if (exactId.test(lines[i])) return i + 1;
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
