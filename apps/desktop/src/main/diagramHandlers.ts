import { clipboard, dialog, nativeImage } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { DiagramStore, exportDiagramPage, setDiagramRenderBridge } from '@flexcrew/core';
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

export async function exportDiagramToFile(
  sessionName: string,
  format: DiagramExportFormat,
  options?: { pageId?: string; svgMarkup?: string; background?: string; scale?: number },
): Promise<string | null> {
  const doc = DiagramStore.loadForSession(desktopSessionStoreRoot(), sessionName);
  const page = DiagramStore.getPage(doc, options?.pageId);

  const buffer =
    format === 'mmd'
      ? await exportDiagramPage(page, 'mmd')
      : await renderMermaidOffscreen({
          source: page.source,
          format,
          theme: page.theme,
          look: page.look,
          background: options?.background,
          scale: options?.scale,
          svgMarkup: options?.svgMarkup,
        });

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
