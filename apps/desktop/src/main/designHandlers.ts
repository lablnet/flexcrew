import { dialog } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { DesignCanvasStore } from '@flexcrew/core/services/design/designCanvasStore.js';
import { designExportExtension, exportDesignDocument } from '@flexcrew/core/services/design/designExport.js';
import type { DesignCanvasPatch, DesignDocument, DesignExportFormat } from '@flexcrew/core/types/design.js';
import { getDesktopAppRoot } from './desktopPaths.js';
import { getDesignWorkspaceFolder } from '@flexcrew/core/services/workspace/designWorkspace.js';

/** Desktop session store — fixed app data root, not a user-picked workspace folder. */
function desktopSessionStoreRoot(): string {
  return getDesktopAppRoot();
}

export function getDesignDocument(sessionName: string) {
  return DesignCanvasStore.loadForSession(desktopSessionStoreRoot(), sessionName);
}

export function patchDesignDocument(sessionName: string, patch: DesignCanvasPatch): DesignDocument {
  // Scoped to this call: a chat working in parallel keeps its own canvas.
  return DesignCanvasStore.run(desktopSessionStoreRoot(), sessionName, () => {
    let doc = DesignCanvasStore.load();
    const artboard = DesignCanvasStore.getArtboard(doc, patch.artboardId);
    doc = DesignCanvasStore.upsertElements(
      doc,
      artboard.id,
      patch.elements ?? [],
      patch.removeElementIds ?? [],
    );
    DesignCanvasStore.save(doc);
    return doc;
  });
}

export async function exportDesignToFile(
  sessionName: string,
  format: DesignExportFormat,
): Promise<string | null> {
  const doc = DesignCanvasStore.loadForSession(desktopSessionStoreRoot(), sessionName);
  const buffer = await exportDesignDocument(doc, format);
  const ext = designExportExtension(format);
  const defaultName = `${doc.name.replace(/[^a-zA-Z0-9._-]/g, '_')}.${ext}`;

  const result = await dialog.showSaveDialog({
    title: `Export design as ${format.toUpperCase()}`,
    defaultPath: path.join(getDesignWorkspaceFolder() ?? desktopSessionStoreRoot(), 'outputs', defaultName),
    filters: [
      { name: format.toUpperCase(), extensions: [ext] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });

  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, buffer);
  return result.filePath;
}