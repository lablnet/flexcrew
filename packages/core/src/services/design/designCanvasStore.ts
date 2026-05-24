import * as fs from 'fs';
import * as path from 'path';
import { getDesignsDir } from '../../paths/flexcrewPaths.js';
import type { DesignArtboard, DesignDocument, DesignElement } from '../../types/design.js';
import { createEmptyDesignDocument } from '../../types/design.js';
import { readJsonFile, writeJsonFile } from '../workspace/jsonFileStore.js';

function designPath(sessionStoreRoot: string, sessionName: string): string {
  const safe = sessionName.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(getDesignsDir(sessionStoreRoot), `${safe}.json`);
}

/**
 * Session-scoped design canvas persistence.
 * Uses `sessionStoreRoot` (desktop app store or CLI project store) — not a user-picked workspace folder.
 */
export class DesignCanvasStore {
  private static sessionStoreRoot: string | null = null;
  private static sessionName: string | null = null;

  static setContext(sessionStoreRoot: string, sessionName: string): void {
    DesignCanvasStore.sessionStoreRoot = path.resolve(sessionStoreRoot);
    DesignCanvasStore.sessionName = sessionName;
  }

  static clearContext(): void {
    DesignCanvasStore.sessionStoreRoot = null;
    DesignCanvasStore.sessionName = null;
  }

  static getSessionStoreRoot(): string {
    return DesignCanvasStore.requireContext().sessionStoreRoot;
  }

  private static requireContext(): { sessionStoreRoot: string; sessionName: string } {
    if (!DesignCanvasStore.sessionStoreRoot || !DesignCanvasStore.sessionName) {
      throw new Error('Design canvas context not configured. Call DesignCanvasStore.setContext() first.');
    }
    return {
      sessionStoreRoot: DesignCanvasStore.sessionStoreRoot,
      sessionName: DesignCanvasStore.sessionName,
    };
  }

  static load(): DesignDocument {
    const { sessionStoreRoot, sessionName } = DesignCanvasStore.requireContext();
    const file = designPath(sessionStoreRoot, sessionName);
    const parsed = readJsonFile<DesignDocument | null>(file, null);
    if (!parsed || !parsed.artboards?.length) {
      const doc = createEmptyDesignDocument(sessionName);
      if (!parsed) {
        DesignCanvasStore.save(doc);
      }
      return doc;
    }
    return parsed;
  }

  static save(doc: DesignDocument): void {
    const { sessionStoreRoot, sessionName } = DesignCanvasStore.requireContext();
    const payload: DesignDocument = {
      ...doc,
      updatedAt: new Date().toISOString(),
    };
    writeJsonFile(designPath(sessionStoreRoot, sessionName), payload);
  }

  static loadForSession(sessionStoreRoot: string, sessionName: string): DesignDocument {
    const prevRoot = DesignCanvasStore.sessionStoreRoot;
    const prevSession = DesignCanvasStore.sessionName;
    DesignCanvasStore.setContext(sessionStoreRoot, sessionName);
    try {
      return DesignCanvasStore.load();
    } finally {
      if (prevRoot && prevSession) {
        DesignCanvasStore.setContext(prevRoot, prevSession);
      } else {
        DesignCanvasStore.clearContext();
      }
    }
  }

  static getArtboard(doc: DesignDocument, artboardId?: string): DesignArtboard {
    if (artboardId) {
      const found = doc.artboards.find((a) => a.id === artboardId);
      if (found) return found;
    }
    return doc.artboards[0];
  }

  static upsertElements(
    doc: DesignDocument,
    artboardId: string | undefined,
    elements: DesignElement[],
    removeIds: string[] = [],
  ): DesignDocument {
    const artboard = DesignCanvasStore.getArtboard(doc, artboardId);
    const removeSet = new Set(removeIds);
    const byId = new Map(artboard.elements.filter((e) => !removeSet.has(e.id)).map((e) => [e.id, e]));
    for (const el of elements) {
      byId.set(el.id, el);
    }
    const updatedArtboards = doc.artboards.map((a) =>
      a.id === artboard.id ? { ...a, elements: [...byId.values()] } : a,
    );
    return { ...doc, artboards: updatedArtboards };
  }
}