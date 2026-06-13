import { BrowserWindow, clipboard, dialog, nativeImage } from 'electron';
import * as fs from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import {
  DiagramStore,
  computeRasterExportPlan,
  exportDiagramPage,
  prepareStandaloneSvg,
  resolveDiagramExportBackground,
  setDiagramRenderBridge,
  type DiagramRenderRequest,
  type SvgBox,
} from '@flexcrew/core';
import type {
  DiagramCanvasPatch,
  DiagramDocument,
  DiagramExportFormat,
  DiagramLook,
  DiagramTheme,
} from '@flexcrew/core/types/diagram.js';
import { getDiagramWorkspaceFolder } from '@flexcrew/core/services/workspace/diagramWorkspace.js';
import { getDesktopAppRoot } from './desktopPaths.js';

const require = createRequire(import.meta.url);
let cachedMermaidScript: string | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();

function desktopSessionStoreRoot(): string {
  return getDesktopAppRoot();
}

function getMermaidScript(): string {
  if (!cachedMermaidScript) {
    const scriptPath = require.resolve('mermaid/dist/mermaid.min.js');
    cachedMermaidScript = fs.readFileSync(scriptPath, 'utf-8');
  }
  return cachedMermaidScript;
}

function resolveMermaidInitConfig(theme?: DiagramTheme, look?: DiagramLook, htmlLabels = false) {
  const resolvedTheme = theme ?? 'dark';
  const base: Record<string, unknown> = {
    startOnLoad: false,
    securityLevel: 'strict',
    theme: resolvedTheme,
    look: look ?? 'classic',
    flowchart: { useMaxWidth: false, htmlLabels, curve: 'basis' },
    sequence: { useMaxWidth: false },
    er: { useMaxWidth: false },
  };
  if (resolvedTheme === 'dark') {
    base.themeVariables = {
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
  }
  return base;
}

/** Serialize offscreen Mermaid renders in a sandboxed hidden BrowserWindow. */
function runSerialized<T>(task: () => Promise<T>): Promise<T> {
  const next = renderQueue.then(task, task);
  renderQueue = next.catch(() => {});
  return next;
}

function withRenderTimeout<T>(promise: Promise<T>, ms = 15_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Diagram export timed out after 15s.')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export interface OffscreenDiagramRenderRequest extends DiagramRenderRequest {
  svgMarkup?: string;
}

export async function renderMermaidOffscreen(req: OffscreenDiagramRenderRequest): Promise<Buffer> {
  return runSerialized(async () => {
    const bg = resolveDiagramExportBackground(req.theme, req.background, req.format);
    const isTransparent = bg === 'transparent' && req.format === 'png';
    const scale = req.format === 'png' ? Math.max(1, Math.min(4, req.scale ?? 2)) : 1;

    const win = new BrowserWindow({
      width: 1600,
      height: 1200,
      show: false,
      frame: false,
      useContentSize: true,
      enableLargerThanScreen: true,
      transparent: isTransparent,
      backgroundColor: isTransparent ? '#00000000' : bg,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: true,
      },
    });

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    const performRender = async (): Promise<Buffer> => {
      const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0;
    padding: 0;
    background: ${isTransparent ? 'transparent' : bg};
    overflow: hidden;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  #root {
    display: inline-block;
    padding: 0;
    margin: 0;
    transform-origin: top left;
  }
  #root svg {
    display: block;
    max-width: none !important;
  }
</style>
</head>
<body><div id="root"></div></body>
</html>`;

      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

      const sourceText = req.source?.trim() ?? '';
      const fallbackSvg = req.svgMarkup?.trim() ?? '';
      if (sourceText) {
        // End with void 0 so Electron IPC does not attempt to structured-clone the UMD module namespace.
        await win.webContents.executeJavaScript(`${getMermaidScript()}\n;void 0;`);
      }

      const initConfig = resolveMermaidInitConfig(req.theme, req.look, false);
      const rendered = (await win.webContents.executeJavaScript(`
        (async () => {
          const root = document.getElementById('root');
          const source = ${JSON.stringify(req.source ?? '')};
          const fallbackSvg = ${JSON.stringify(fallbackSvg)};
          let rawSvg = '';
          if (source.trim()) {
            try {
              mermaid.initialize(${JSON.stringify(initConfig)});
              const id = 'diagram-' + Date.now();
              const result = await mermaid.render(id, source);
              rawSvg = result.svg;
            } catch (err) {
              if (!fallbackSvg) throw err;
              rawSvg = fallbackSvg;
            }
          } else {
            rawSvg = fallbackSvg;
          }
          root.innerHTML = rawSvg;
          const svgEl = root.querySelector('svg');
          let bbox = null;
          let contentRect = null;
          if (svgEl) {
            svgEl.removeAttribute('style');
            const vb = svgEl.getAttribute('viewBox');
            if (vb) {
              const parts = vb.trim().split(/[\\s,]+/).map(Number);
              if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
                svgEl.setAttribute('width', String(Math.ceil(parts[2])));
                svgEl.setAttribute('height', String(Math.ceil(parts[3])));
              }
            }
            try {
              const b = svgEl.getBBox();
              if (b && Number.isFinite(b.width) && Number.isFinite(b.height) && b.width > 0 && b.height > 0) {
                bbox = { x: b.x, y: b.y, width: b.width, height: b.height };
              }
            } catch {}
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
          }
          return { svg: root.innerHTML, bbox, contentRect };
        })()
      `)) as { svg: string; bbox: SvgBox | null; contentRect: { width: number; height: number } | null };

      const standalone = prepareStandaloneSvg(rendered.svg, {
        theme: req.theme,
        background: req.background,
        format: req.format,
        bbox: rendered.bbox,
        contentRect: rendered.contentRect,
        padding: 28,
      });

      if (req.format === 'svg') {
        const xmlPrefix = standalone.svg.startsWith('<?xml')
          ? ''
          : '<?xml version="1.0" encoding="UTF-8"?>\n';
        return Buffer.from(`${xmlPrefix}${standalone.svg}`, 'utf-8');
      }

      if (req.format === 'png') {
        const plan = computeRasterExportPlan(standalone.bounds, scale, 4096);
        const hasForeignObject = /<foreignObject\b/i.test(standalone.svg);

        // Primary path: direct offscreen Canvas 2D SVG rasterization (immune to OS window clamping).
        if (!hasForeignObject) {
          const dataUrl = (await win.webContents.executeJavaScript(`
            (async () => {
              const canvas = document.createElement('canvas');
              canvas.width = ${plan.canvasWidth};
              canvas.height = ${plan.canvasHeight};
              const ctx = canvas.getContext('2d');
              if (!ctx) return null;
              ${
                standalone.background !== 'transparent'
                  ? `ctx.fillStyle = ${JSON.stringify(standalone.background)};
              ctx.fillRect(0, 0, canvas.width, canvas.height);`
                  : ''
              }
              const img = new Image();
              const loaded = await new Promise((resolve) => {
                img.onload = () => resolve(true);
                img.onerror = () => resolve(false);
                img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(standalone.svg)});
              });
              if (!loaded) return null;
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              return canvas.toDataURL('image/png');
            })()
          `)) as string | null;

          if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
            const buf = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
            if (!nativeImage.createFromBuffer(buf).isEmpty()) {
              return buf;
            }
          }
        }

        // Fallback path (e.g. foreignObject diagrams): fit whole SVG inside actual OS viewport before capturePage.
        await win.webContents.executeJavaScript(`
          (() => {
            const root = document.getElementById('root');
            root.innerHTML = ${JSON.stringify(standalone.svg)};
            root.style.transform = '';
            return void 0;
          })()
        `);
        win.setContentSize(standalone.bounds.width, standalone.bounds.height);
        const actualViewport = (await win.webContents.executeJavaScript(`
          (() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
            resolve({ width: window.innerWidth, height: window.innerHeight });
          }))))()
        `)) as { width: number; height: number };

        const fit = computeRasterExportPlan(standalone.bounds, scale, 4096, actualViewport);
        if (fit.cssScale < 1) {
          await win.webContents.executeJavaScript(`
            (() => {
              const root = document.getElementById('root');
              root.style.transform = 'scale(${fit.cssScale})';
              return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
            })()
          `);
        }
        await new Promise((r) => setTimeout(r, 80));
        const img = await win.webContents.capturePage({
          x: 0,
          y: 0,
          width: fit.captureWidth,
          height: fit.captureHeight,
        });
        return img.toPNG();
      }

      // PDF export — vector output sized cleanly to full standalone SVG bounds.
      await win.webContents.executeJavaScript(`
        (() => {
          const root = document.getElementById('root');
          root.innerHTML = ${JSON.stringify(standalone.svg)};
          root.style.transform = '';
          return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        })()
      `);
      win.setContentSize(standalone.bounds.width, standalone.bounds.height);
      const widthInches = Math.max(3, standalone.bounds.width / 96);
      const heightInches = Math.max(2, standalone.bounds.height / 96);
      const pdf = await win.webContents.printToPDF({
        printBackground: true,
        margins: { marginType: 'none' },
        pageSize: { width: widthInches, height: heightInches },
      });
      return Buffer.from(pdf);
    };

    try {
      return await withRenderTimeout(performRender());
    } finally {
      if (!win.isDestroyed()) {
        win.destroy();
      }
    }
  });
}

export function registerDiagramRenderBridge(): void {
  setDiagramRenderBridge(renderMermaidOffscreen);
}

export function getDiagramDocument(sessionName: string): DiagramDocument {
  return DiagramStore.loadForSession(desktopSessionStoreRoot(), sessionName);
}

export function patchDiagramDocument(sessionName: string, patch: DiagramCanvasPatch): DiagramDocument {
  DiagramStore.setContext(desktopSessionStoreRoot(), sessionName);
  const current = DiagramStore.load();
  const next = DiagramStore.applyPatch(current, patch);
  DiagramStore.save(next);
  return next;
}

export function restoreDiagramRevision(
  sessionName: string,
  pageId: string | undefined,
  revisionId: string,
): DiagramDocument {
  DiagramStore.setContext(desktopSessionStoreRoot(), sessionName);
  const current = DiagramStore.load();
  const next = DiagramStore.restoreRevision(current, pageId, revisionId);
  DiagramStore.save(next);
  return next;
}

export async function exportDiagramToFile(
  sessionName: string,
  format: DiagramExportFormat,
  options?: { pageId?: string; svgMarkup?: string; background?: string; scale?: number },
): Promise<string | null> {
  const doc = DiagramStore.loadForSession(desktopSessionStoreRoot(), sessionName);
  const page = DiagramStore.getPage(doc, options?.pageId);

  let buffer: Buffer;
  if (format === 'mmd') {
    buffer = await exportDiagramPage(page, 'mmd');
  } else {
    buffer = await renderMermaidOffscreen({
      source: page.source,
      format,
      theme: page.theme,
      look: page.look,
      background: options?.background,
      scale: options?.scale,
      svgMarkup: options?.svgMarkup,
    });
  }

  const safeBase = `${doc.name}-${page.name}`
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^_+|_+$/g, '') || 'diagram';
  const defaultName = `${safeBase}.${format}`;
  const defaultRoot = getDiagramWorkspaceFolder() ?? desktopSessionStoreRoot();

  const result = await dialog.showSaveDialog({
    title: `Export diagram as ${format.toUpperCase()}`,
    defaultPath: path.join(defaultRoot, 'outputs', defaultName),
    filters: [
      { name: format.toUpperCase(), extensions: [format] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });

  if (result.canceled || !result.filePath) return null;
  fs.mkdirSync(path.dirname(result.filePath), { recursive: true });
  fs.writeFileSync(result.filePath, buffer);
  return result.filePath;
}

export async function copyDiagramPngToClipboard(
  sessionName: string,
  options?: { pageId?: string; svgMarkup?: string; background?: string; scale?: number },
): Promise<boolean> {
  const doc = DiagramStore.loadForSession(desktopSessionStoreRoot(), sessionName);
  const page = DiagramStore.getPage(doc, options?.pageId);
  const buffer = await renderMermaidOffscreen({
    source: page.source,
    format: 'png',
    theme: page.theme,
    look: page.look,
    background: options?.background,
    scale: options?.scale ?? 2,
    svgMarkup: options?.svgMarkup,
  });
  const image = nativeImage.createFromBuffer(buffer);
  if (image.isEmpty()) return false;
  clipboard.writeImage(image);
  return true;
}
