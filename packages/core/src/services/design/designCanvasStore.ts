import { AsyncLocalStorage } from 'node:async_hooks';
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
 * Supports both instance-based usage (stateless, concurrency-safe) and backwards-compatible static delegation.
 */
export class DesignCanvasStore {
  readonly sessionStoreRoot: string;
  readonly sessionName: string;

  constructor(sessionStoreRoot: string, sessionName: string) {
    this.sessionStoreRoot = path.resolve(sessionStoreRoot);
    this.sessionName = sessionName;
  }

  getFilePath(): string {
    return designPath(this.sessionStoreRoot, this.sessionName);
  }

  load(): DesignDocument {
    const file = this.getFilePath();
    const parsed = readJsonFile<DesignDocument | null>(file, null);
    if (!parsed || !parsed.artboards?.length) {
      const doc = createEmptyDesignDocument(this.sessionName);
      if (!parsed) {
        this.save(doc);
      }
      return doc;
    }
    return parsed;
  }

  save(doc: DesignDocument): void {
    const payload: DesignDocument = {
      ...doc,
      updatedAt: new Date().toISOString(),
    };
    writeJsonFile(this.getFilePath(), payload);
  }

  // --- Static Context Delegation for Backwards Compatibility ---
  private static defaultContext: DesignCanvasStore | null = null;
  /** The chat a tool call belongs to; wins over `defaultContext` so parallel chats cannot see each other. */
  private static readonly scoped = new AsyncLocalStorage<DesignCanvasStore>();

  /** Run `action` (and everything it awaits) against one chat's store, never the process-wide default. */
  static run<T>(sessionStoreRoot: string, sessionName: string, action: () => T): T {
    return DesignCanvasStore.scoped.run(new DesignCanvasStore(sessionStoreRoot, sessionName), action);
  }

  static setContext(sessionStoreRoot: string, sessionName: string): void {
    DesignCanvasStore.defaultContext = new DesignCanvasStore(sessionStoreRoot, sessionName);
  }

  static clearContext(): void {
    DesignCanvasStore.defaultContext = null;
  }

  static getSessionStoreRoot(): string {
    return DesignCanvasStore.requireContext().sessionStoreRoot;
  }

  private static requireContext(): DesignCanvasStore {
    const scoped = DesignCanvasStore.scoped.getStore();
    if (scoped) return scoped;
    if (!DesignCanvasStore.defaultContext) {
      throw new Error('Design canvas context not configured. Call DesignCanvasStore.setContext() first.');
    }
    return DesignCanvasStore.defaultContext;
  }

  static load(): DesignDocument {
    return DesignCanvasStore.requireContext().load();
  }

  static save(doc: DesignDocument): void {
    DesignCanvasStore.requireContext().save(doc);
  }

  static loadForSession(sessionStoreRoot: string, sessionName: string): DesignDocument {
    const store = new DesignCanvasStore(sessionStoreRoot, sessionName);
    return store.load();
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