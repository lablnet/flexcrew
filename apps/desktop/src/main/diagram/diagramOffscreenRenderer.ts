import { BrowserWindow, nativeImage, session } from 'electron';
import * as fs from 'fs';
import { createRequire } from 'module';
import {
  buildMermaidInitConfig,
  computeRasterExportPlan,
  prepareStandaloneSvg,
  resolveDiagramExportBackground,
  type DiagramRenderRequest,
  type SvgBox,
} from '@flexcrew/core';
import {
  buildCanvasRasterScript,
  buildMeasureViewportScript,
  buildMountSvgScript,
  buildOffscreenHtml,
  buildRenderAndMeasureScript,
} from './diagramDomScripts.js';

const require = createRequire(import.meta.url);
let cachedMermaidScript: string | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();

function getMermaidScript(): string {
  if (!cachedMermaidScript) {
    const scriptPath = require.resolve('mermaid/dist/mermaid.min.js');
    cachedMermaidScript = fs.readFileSync(scriptPath, 'utf-8');
  }
  return cachedMermaidScript;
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

/**
 * Render Mermaid diagrams offscreen into full-bounds SVG, high-DPI PNG, or vector PDF.
 * Uses direct Canvas 2D SVG rasterization for pure-SVG diagrams so large canvases are never
 * truncated by OS BrowserWindow display clamping.
 */
export async function renderMermaidOffscreen(req: OffscreenDiagramRenderRequest): Promise<Buffer> {
  return runSerialized(async () => {
    const bg = resolveDiagramExportBackground(req.theme, req.background, req.format);
    const isTransparent = bg === 'transparent' && req.format === 'png';
    const scale = req.format === 'png' ? Math.max(1, Math.min(4, req.scale ?? 2)) : 1;

    const diagramPartition = session.fromPartition(`diagram-offscreen-${Date.now()}`, { cache: false });
    diagramPartition.webRequest.onBeforeRequest((details, callback) => {
      try {
        const protocol = new URL(details.url).protocol;
        callback({ cancel: protocol !== 'data:' && protocol !== 'blob:' });
      } catch {
        callback({ cancel: true });
      }
    });
    diagramPartition.setPermissionRequestHandler((_wc, _perm, callback) => callback(false));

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
        session: diagramPartition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        javascript: true,
      },
    });

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.on('will-redirect', (event) => event.preventDefault());

    const performRender = async (): Promise<Buffer> => {
      const html = buildOffscreenHtml(isTransparent ? 'transparent' : bg);
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

      const sourceText = req.source?.trim() ?? '';
      const fallbackSvg = req.svgMarkup?.trim() ?? '';
      if (sourceText) {
        // End with void 0 so Electron IPC does not attempt to structured-clone the UMD module namespace.
        await win.webContents.executeJavaScript(`${getMermaidScript()}\n;void 0;`);
      }

      const initConfig = buildMermaidInitConfig(req.theme, req.look, false);
      const rendered = (await win.webContents.executeJavaScript(
        buildRenderAndMeasureScript({ source: req.source ?? '', fallbackSvg, initConfig }),
      )) as { svg: string; bbox: SvgBox | null; contentRect: { width: number; height: number } | null };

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
        const dataUrl = (await win.webContents.executeJavaScript(
          buildCanvasRasterScript({
            svgMarkup: standalone.svg,
            width: plan.canvasWidth,
            height: plan.canvasHeight,
            background: standalone.background,
          }),
        )) as string | null;

        if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
          const buf = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
          if (!nativeImage.createFromBuffer(buf).isEmpty()) {
            return buf;
          }
        }

        // Fallback path if Canvas 2D encoding is unavailable: fit whole SVG inside OS viewport before capturePage.
        await win.webContents.executeJavaScript(buildMountSvgScript(standalone.svg));
        win.setContentSize(standalone.bounds.width, standalone.bounds.height);
        const actualViewport = (await win.webContents.executeJavaScript(
          buildMeasureViewportScript(),
        )) as { width: number; height: number };

        const fit = computeRasterExportPlan(standalone.bounds, scale, 4096, actualViewport);
        if (fit.cssScale < 1) {
          await win.webContents.executeJavaScript(buildMountSvgScript(standalone.svg, fit.cssScale));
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
      await win.webContents.executeJavaScript(buildMountSvgScript(standalone.svg));
      win.setContentSize(standalone.bounds.width, standalone.bounds.height);
      const pdf = await win.webContents.printToPDF({
        printBackground: true,
        margins: { marginType: 'none' },
        pageSize: {
          width: Math.max(3, standalone.bounds.width / 96),
          height: Math.max(2, standalone.bounds.height / 96),
        },
      });
      return Buffer.from(pdf);
    };

    try {
      return await withRenderTimeout(performRender());
    } finally {
      if (!win.isDestroyed()) {
        win.destroy();
      }
      await diagramPartition.clearStorageData().catch(() => {});
    }
  });
}
