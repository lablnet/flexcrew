import { clipboard, dialog, nativeImage } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import {
  DiagramStore,
  exportDiagramPage,
  prepareStandaloneSvg,
  setDiagramRenderBridge,
} from '@flexcrew/core';
import type {
  DiagramCanvasPatch,
  DiagramDocument,
  DiagramExportFormat,
} from '@flexcrew/core/types/diagram.js';
import { getDiagramWorkspaceFolder } from '@flexcrew/core/services/workspace/diagramWorkspace.js';
import { getDesktopAppRoot } from './desktopPaths.js';
import { renderMermaidOffscreen } from './diagram/diagramOffscreenRenderer.js';

export { renderMermaidOffscreen, type OffscreenDiagramRenderRequest } from './diagram/diagramOffscreenRenderer.js';

function desktopSessionStoreRoot(): string {
  return getDesktopAppRoot();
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

function decodePngDataUrl(dataUrl?: string): Buffer | null {
  const prefix = 'data:image/png;base64,';
  if (!dataUrl || !dataUrl.startsWith(prefix)) return null;
  try {
    const buf = Buffer.from(dataUrl.slice(prefix.length), 'base64');
    return buf.length > 0 && !nativeImage.createFromBuffer(buf).isEmpty() ? buf : null;
  } catch {
    return null;
  }
}

export async function exportDiagramToFile(
  sessionName: string,
  format: DiagramExportFormat,
  options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number },
): Promise<string | null> {
  const doc = DiagramStore.loadForSession(desktopSessionStoreRoot(), sessionName);
  const page = DiagramStore.getPage(doc, options?.pageId);

  let buffer: Buffer;
  if (format === 'mmd') {
    buffer = await exportDiagramPage(page, 'mmd');
  } else if (format === 'png') {
    const decoded = decodePngDataUrl(options?.pngDataUrl);
    buffer =
      decoded ??
      (await renderMermaidOffscreen({
        source: page.source,
        format: 'png',
        theme: page.theme,
        look: page.look,
        background: options?.background,
        scale: options?.scale,
        svgMarkup: options?.svgMarkup,
      }));
  } else if (format === 'svg' && options?.svgMarkup) {
    const normalized = options.svgMarkup.includes('data-diagram-bg="true"')
      ? options.svgMarkup
      : prepareStandaloneSvg(options.svgMarkup, {
          theme: page.theme,
          background: options.background,
          format: 'svg',
          padding: 28,
        }).svg;
    const xmlPrefix = normalized.startsWith('<?xml') ? '' : '<?xml version="1.0" encoding="UTF-8"?>\n';
    buffer = Buffer.from(`${xmlPrefix}${normalized}`, 'utf-8');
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

  const safeBase =
    `${doc.name}-${page.name}`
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
  options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number },
): Promise<boolean> {
  const doc = DiagramStore.loadForSession(desktopSessionStoreRoot(), sessionName);
  const page = DiagramStore.getPage(doc, options?.pageId);
  const buffer =
    decodePngDataUrl(options?.pngDataUrl) ??
    (await renderMermaidOffscreen({
      source: page.source,
      format: 'png',
      theme: page.theme,
      look: page.look,
      background: options?.background,
      scale: options?.scale ?? 2,
      svgMarkup: options?.svgMarkup,
    }));
  const image = nativeImage.createFromBuffer(buffer);
  if (image.isEmpty()) return false;
  clipboard.writeImage(image);
  return true;
}
