import { BrowserWindow, clipboard, dialog, nativeImage } from 'electron';
import * as fs from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import {
  DiagramStore,
  exportDiagramPage,
  setDiagramRenderBridge,
  type DiagramRenderRequest,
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

function resolveThemeBackground(theme?: DiagramTheme, background?: string): string {
  if (background) return background;
  if (theme === 'default' || theme === 'neutral' || theme === 'forest' || theme === 'base') {
    return '#ffffff';
  }
  return '#0f1016';
}

function resolveMermaidInitConfig(theme?: DiagramTheme, look?: DiagramLook) {
  const resolvedTheme = theme ?? 'dark';
  const base: Record<string, unknown> = {
    startOnLoad: false,
    securityLevel: 'strict',
    theme: resolvedTheme,
    look: look ?? 'classic',
    flowchart: { useMaxWidth: false, htmlLabels: true, curve: 'basis' },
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
    const bg = resolveThemeBackground(req.theme, req.background);
    const isTransparent = bg === 'transparent' && req.format === 'png';
    const scale = req.format === 'png' ? Math.max(1, Math.min(4, req.scale ?? 2)) : 1;
    const padding = 28;

    const win = new BrowserWindow({
      width: 1200,
      height: 800,
      show: false,
      frame: false,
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
    padding: ${padding}px;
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

      const preRenderedSvg = req.svgMarkup?.trim();
      if (!preRenderedSvg) {
        // End with void 0 so Electron IPC does not attempt to structured-clone the UMD module namespace.
        await win.webContents.executeJavaScript(`${getMermaidScript()}\n;void 0;`);
      }

      const initConfig = resolveMermaidInitConfig(req.theme, req.look);
      const rendered = (await win.webContents.executeJavaScript(`
        (async () => {
          const root = document.getElementById('root');
          ${
            preRenderedSvg
              ? `root.innerHTML = ${JSON.stringify(preRenderedSvg)};`
              : `mermaid.initialize(${JSON.stringify(initConfig)});
          const id = 'diagram-' + Date.now();
          const result = await mermaid.render(id, ${JSON.stringify(req.source)});
          root.innerHTML = result.svg;`
          }
          const svgEl = root.querySelector('svg');
          if (svgEl) {
            svgEl.removeAttribute('style');
            const viewBox = svgEl.getAttribute('viewBox');
            if (viewBox) {
              const parts = viewBox.trim().split(/\\s+/).map(Number);
              if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
                svgEl.setAttribute('width', String(Math.ceil(parts[2])));
                svgEl.setAttribute('height', String(Math.ceil(parts[3])));
              }
            }
          }
          const rect = (svgEl || root).getBoundingClientRect();
          const width = Math.max(160, Math.ceil(rect.width));
          const height = Math.max(120, Math.ceil(rect.height));
          return { svg: root.innerHTML, width, height };
        })()
      `)) as { svg: string; width: number; height: number };

      if (req.format === 'svg') {
        const xmlPrefix = rendered.svg.startsWith('<?xml')
          ? ''
          : '<?xml version="1.0" encoding="UTF-8"?>\n';
        return Buffer.from(`${xmlPrefix}${rendered.svg}`, 'utf-8');
      }

      const contentW = Math.min(3600, rendered.width + padding * 2);
      const contentH = Math.min(3600, rendered.height + padding * 2);

      if (req.format === 'png') {
        const scaledW = Math.min(4096, Math.ceil(contentW * scale));
        const scaledH = Math.min(4096, Math.ceil(contentH * scale));
        const effectiveScale = Math.min(scale, scaledW / contentW, scaledH / contentH);
        await win.webContents.executeJavaScript(`
          (() => {
            const root = document.getElementById('root');
            root.style.transform = 'scale(${effectiveScale})';
            return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
          })()
        `);
        win.setContentSize(scaledW, scaledH);
        await new Promise((r) => setTimeout(r, 80));
        const img = await win.webContents.capturePage({ x: 0, y: 0, width: scaledW, height: scaledH });
        return img.toPNG();
      }

      // PDF export — vector output sized cleanly to diagram bounds.
      win.setContentSize(contentW, contentH);
      await win.webContents.executeJavaScript(`
        (() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))))()
      `);
      const widthInches = Math.max(3, contentW / 96);
      const heightInches = Math.max(2, contentH / 96);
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
  if (format === 'svg' && options?.svgMarkup) {
    const xmlPrefix = options.svgMarkup.startsWith('<?xml')
      ? ''
      : '<?xml version="1.0" encoding="UTF-8"?>\n';
    buffer = Buffer.from(`${xmlPrefix}${options.svgMarkup}`, 'utf-8');
  } else if ((format === 'png' || format === 'pdf') && options?.svgMarkup) {
    buffer = await renderMermaidOffscreen({
      source: page.source,
      format,
      theme: page.theme,
      look: page.look,
      background: options.background,
      scale: options.scale,
      svgMarkup: options.svgMarkup,
    });
  } else {
    buffer = await exportDiagramPage(page, format, {
      background: options?.background,
      scale: options?.scale,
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
  const scale = options?.scale ?? 2;
  const buffer = options?.svgMarkup
    ? await renderMermaidOffscreen({
        source: page.source,
        format: 'png',
        theme: page.theme,
        look: page.look,
        background: options.background,
        scale,
        svgMarkup: options.svgMarkup,
      })
    : await exportDiagramPage(page, 'png', {
        background: options?.background,
        scale,
      });
  const image = nativeImage.createFromBuffer(buffer);
  if (image.isEmpty()) return false;
  clipboard.writeImage(image);
  return true;
}
