import type { DiagramLook, DiagramTheme } from '../../types/diagram.js';

export const DARK_MERMAID_THEME_VARIABLES = {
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
} as const;

export interface MermaidInitConfig {
  startOnLoad: boolean;
  securityLevel: 'strict';
  suppressErrorRendering: boolean;
  htmlLabels: boolean;
  theme: DiagramTheme;
  look: DiagramLook;
  themeVariables?: Record<string, string>;
  flowchart: { useMaxWidth: boolean; htmlLabels: boolean; curve: 'basis' };
  sequence: { useMaxWidth: boolean };
  er: { useMaxWidth: boolean };
  class: { useMaxWidth: boolean; htmlLabels: boolean };
  state: { useMaxWidth: boolean };
}

/** Build shared Mermaid initialization config for both Studio preview and offscreen export. */
export function buildMermaidInitConfig(
  theme: DiagramTheme = 'dark',
  look: DiagramLook = 'classic',
  htmlLabels = false,
): MermaidInitConfig {
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    htmlLabels,
    theme,
    look,
    ...(theme === 'dark' ? { themeVariables: { ...DARK_MERMAID_THEME_VARIABLES } } : {}),
    flowchart: { useMaxWidth: false, htmlLabels, curve: 'basis' },
    sequence: { useMaxWidth: false },
    er: { useMaxWidth: false },
    class: { useMaxWidth: false, htmlLabels },
    state: { useMaxWidth: false },
  };
}

export interface SvgBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SvgExportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  viewBox: string;
}

export interface ComputeSvgBoundsInput {
  viewBox?: string | null;
  widthAttr?: string | null;
  heightAttr?: string | null;
  bbox?: SvgBox | null;
  contentRect?: { width: number; height: number } | null;
  padding?: number;
}

export interface PrepareStandaloneSvgOptions {
  theme?: DiagramTheme;
  background?: string;
  format?: 'svg' | 'png' | 'pdf';
  bbox?: SvgBox | null;
  contentRect?: { width: number; height: number } | null;
  padding?: number;
}

export interface RasterExportPlan {
  pixelScale: number;
  canvasWidth: number;
  canvasHeight: number;
  cssScale: number;
  captureWidth: number;
  captureHeight: number;
}

/** Resolve the canvas/page fill color for Mermaid diagram exports. */
export function resolveDiagramExportBackground(
  theme?: DiagramTheme,
  background?: string,
  format?: 'svg' | 'png' | 'pdf',
): string {
  if (background === 'transparent' && format === 'png') return 'transparent';
  if (background && background !== 'transparent') return background;
  if (theme === 'default' || theme === 'neutral' || theme === 'forest' || theme === 'base') {
    return '#ffffff';
  }
  return '#0f1016';
}

function isValidBox(box: SvgBox | null | undefined): box is SvgBox {
  return Boolean(
    box &&
      Number.isFinite(box.x) &&
      Number.isFinite(box.y) &&
      Number.isFinite(box.width) &&
      Number.isFinite(box.height) &&
      box.width > 0 &&
      box.height > 0,
  );
}

function parseViewBox(raw?: string | null): SvgBox | null {
  if (!raw) return null;
  const parts = raw.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4) return null;
  const [x, y, width, height] = parts;
  const box = { x, y, width, height };
  return isValidBox(box) ? box : null;
}

function parseNumericLength(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('%') || /[a-z]+$/i.test(trimmed.replace(/px$/i, ''))) {
    return null;
  }
  const num = Number.parseFloat(trimmed.replace(/px$/i, ''));
  return Number.isFinite(num) && num > 0 ? num : null;
}

function unionBoxes(boxes: SvgBox[]): SvgBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const b of boxes) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Compute padded SVG bounds by unioning any existing `viewBox`, measured `getBBox()`,
 * and DOM pixel extent so outer subgraphs, negative coordinates, and labels are never clipped.
 */
export function computeSvgExportBounds(input: ComputeSvgBoundsInput): SvgExportBounds {
  const vb = parseViewBox(input.viewBox);
  const bbox = isValidBox(input.bbox) ? input.bbox : null;
  const rect =
    input.contentRect &&
    Number.isFinite(input.contentRect.width) &&
    Number.isFinite(input.contentRect.height) &&
    input.contentRect.width > 0 &&
    input.contentRect.height > 0
      ? input.contentRect
      : null;

  let base: SvgBox;
  if (vb && bbox) {
    base = unionBoxes([vb, bbox]);
  } else if (vb ?? bbox) {
    base = (vb ?? bbox)!;
  } else {
    base = {
      x: 0,
      y: 0,
      width: parseNumericLength(input.widthAttr) ?? rect?.width ?? 640,
      height: parseNumericLength(input.heightAttr) ?? rect?.height ?? 360,
    };
  }

  const expandedWidth = rect ? Math.max(base.width, rect.width) : base.width;
  const expandedHeight = rect ? Math.max(base.height, rect.height) : base.height;
  const pad = Math.max(0, input.padding ?? 28);

  const x = Math.floor(base.x - pad);
  const y = Math.floor(base.y - pad);
  const width = Math.max(160, Math.ceil(expandedWidth + pad * 2));
  const height = Math.max(120, Math.ceil(expandedHeight + pad * 2));

  return {
    x,
    y,
    width,
    height,
    viewBox: `${x} ${y} ${width} ${height}`,
  };
}

const SVG_ATTR_RE = /(\s*)([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function readAttr(attrs: string, name: string): string | null {
  const target = name.toLowerCase();
  for (const match of attrs.matchAll(SVG_ATTR_RE)) {
    if (match[2]?.toLowerCase() === target) {
      return match[3] ?? match[4] ?? null;
    }
  }
  return null;
}

function stripAttrs(attrs: string, names: string[]): string {
  const targets = new Set(names.map((n) => n.toLowerCase()));
  return attrs
    .replace(SVG_ATTR_RE, (full, _ws, attrName: string) =>
      targets.has(attrName.toLowerCase()) ? '' : full,
    )
    .trim();
}

/**
 * Normalize Mermaid SVG markup into a self-contained SVG with explicit pixel `width`/`height`,
 * unioned/padded `viewBox`, and an explicit background `<rect>` matching the diagram theme.
 */
export function prepareStandaloneSvg(
  svgMarkup: string,
  options?: PrepareStandaloneSvgOptions,
): { svg: string; bounds: SvgExportBounds; background: string } {
  const openTagRe = /<svg\b([^>]*)>/i;
  const match = openTagRe.exec(svgMarkup);
  const rawAttrs = match ? match[1] : '';

  const bounds = computeSvgExportBounds({
    viewBox: readAttr(rawAttrs, 'viewBox'),
    widthAttr: readAttr(rawAttrs, 'width'),
    heightAttr: readAttr(rawAttrs, 'height'),
    bbox: options?.bbox,
    contentRect: options?.contentRect,
    padding: options?.padding,
  });

  const background = resolveDiagramExportBackground(
    options?.theme,
    options?.background,
    options?.format,
  );

  if (!match) {
    return { svg: svgMarkup, bounds, background };
  }

  let preserved = stripAttrs(rawAttrs, ['width', 'height', 'viewBox', 'style']);
  if (!/(?:^|\s)xmlns\s*=/i.test(preserved)) {
    preserved = `${preserved} xmlns="http://www.w3.org/2000/svg"`.trim();
  }
  if (!/(?:^|\s)xmlns:xlink\s*=/i.test(preserved)) {
    preserved = `${preserved} xmlns:xlink="http://www.w3.org/1999/xlink"`.trim();
  }

  const bgStyle = background !== 'transparent' ? ` background-color: ${background};` : '';
  const openTag = `<svg ${preserved} width="${bounds.width}" height="${bounds.height}" viewBox="${bounds.viewBox}" style="max-width: none; display: block;${bgStyle}">`;

  const afterOpen = svgMarkup.slice(match.index + match[0].length);
  const cleanedBody = afterOpen.replace(
    /<rect\b[^>]*data-diagram-bg=(["'])true\1[^>]*\/?>(?:\s*<\/rect>)?/gi,
    '',
  );
  const bgRect =
    background !== 'transparent'
      ? `\n<rect data-diagram-bg="true" x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}" fill="${background}"/>`
      : '';

  const svg = `${svgMarkup.slice(0, match.index)}${openTag}${bgRect}${cleanedBody}`;
  return { svg, bounds, background };
}

/**
 * Compute pixel canvas dimensions and OS-viewport-safe `capturePage` fallback scaling
 * so high-DPI raster exports never clip large diagrams against screen bounds.
 */
export function computeRasterExportPlan(
  bounds: { width: number; height: number },
  requestedScale = 2,
  maxDimension = 4096,
  actualViewport?: { width: number; height: number },
): RasterExportPlan {
  const safeW = Math.max(1, bounds.width);
  const safeH = Math.max(1, bounds.height);
  const desiredScale = Math.max(1, requestedScale);
  const pixelScale = Math.min(desiredScale, maxDimension / safeW, maxDimension / safeH);

  const canvasWidth = Math.max(1, Math.round(safeW * pixelScale));
  const canvasHeight = Math.max(1, Math.round(safeH * pixelScale));

  const hasViewport =
    actualViewport &&
    Number.isFinite(actualViewport.width) &&
    Number.isFinite(actualViewport.height) &&
    actualViewport.width > 0 &&
    actualViewport.height > 0;

  const cssScale = hasViewport
    ? Math.min(1, actualViewport.width / safeW, actualViewport.height / safeH)
    : 1;

  const captureWidth = Math.max(1, Math.floor(safeW * cssScale));
  const captureHeight = Math.max(1, Math.floor(safeH * cssScale));

  return {
    pixelScale,
    canvasWidth,
    canvasHeight,
    cssScale,
    captureWidth,
    captureHeight,
  };
}
