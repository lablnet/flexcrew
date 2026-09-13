import { AsyncLocalStorage } from 'node:async_hooks';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { getDiagramsDir } from '../../paths/flexcrewPaths.js';
import type {
  DiagramCanvasPatch,
  DiagramDocument,
  DiagramPage,
  DiagramRevision,
} from '../../types/diagram.js';
import { createEmptyDiagramDocument, createEmptyDiagramPage } from '../../types/diagram.js';
import { isDiagramSessionName } from '../../utils/sessionNames.js';
import { readJsonFile, writeJsonFile } from '../workspace/jsonFileStore.js';
import { detectDiagramDirection, detectDiagramType } from './mermaidValidator.js';

const MAX_REVISIONS_PER_PAGE = 30;

function diagramPath(sessionStoreRoot: string, sessionName: string): string {
  const safe = sessionName.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(getDiagramsDir(sessionStoreRoot), `${safe}.json`);
}

function appendRevisionIfChanged(
  page: DiagramPage,
  nextSource: string,
  author: 'agent' | 'user',
  summary?: string,
): DiagramRevision[] {
  const trimmed = nextSource.trim();
  if (!trimmed) return page.revisions;
  const last = page.revisions[page.revisions.length - 1];
  if (last && last.source === nextSource) return page.revisions;
  const entry: DiagramRevision = {
    id: `rev-${randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    source: nextSource,
    author,
    ...(summary ? { summary } : {}),
  };
  const updated = [...page.revisions, entry];
  return updated.length > MAX_REVISIONS_PER_PAGE
    ? updated.slice(updated.length - MAX_REVISIONS_PER_PAGE)
    : updated;
}

function applySearchReplace(
  source: string,
  replacements: Array<{ search: string; replace: string }>,
): string {
  let next = source;
  for (const { search, replace } of replacements) {
    if (!search) {
      throw new Error('search_replace search string must not be empty.');
    }
    if (!next.includes(search)) {
      throw new Error(`search_replace target not found in Mermaid source: ${search.slice(0, 80)}`);
    }
    next = next.replace(search, replace);
  }
  return next;
}

/**
 * Session-scoped Mermaid diagram workbook persistence.
 * Stores multi-page diagram documents and revision history under the session store root.
 */
export class DiagramStore {
  readonly sessionStoreRoot: string;
  readonly sessionName: string;

  constructor(sessionStoreRoot: string, sessionName: string) {
    this.sessionStoreRoot = path.resolve(sessionStoreRoot);
    this.sessionName = sessionName;
  }

  getFilePath(): string {
    return diagramPath(this.sessionStoreRoot, this.sessionName);
  }

  load(): DiagramDocument {
    const file = this.getFilePath();
    const parsed = readJsonFile<DiagramDocument | null>(file, null);
    if (!parsed || !parsed.pages?.length) {
      const doc = createEmptyDiagramDocument(this.sessionName);
      if (!parsed) {
        this.save(doc);
      }
      return { ...doc, sessionName: this.sessionName };
    }
    const activeValid = parsed.pages.some((p) => p.id === parsed.activePageId);
    const hydrated: DiagramDocument = {
      ...parsed,
      sessionName: parsed.sessionName ?? this.sessionName,
      activePageId: activeValid ? parsed.activePageId : parsed.pages[0].id,
    };
    return hydrated;
  }

  save(doc: DiagramDocument): void {
    const payload: DiagramDocument = {
      ...doc,
      sessionName: this.sessionName,
      updatedAt: new Date().toISOString(),
    };
    writeJsonFile(this.getFilePath(), payload);
  }

  /**
   * Resolve the most recently worked-on Diagram session on disk so reopening Diagram
   * mode restores prior work instead of creating an empty workbook.
   */
  static latestSessionName(sessionStoreRoot: string): string | null {
    const dir = getDiagramsDir(sessionStoreRoot);
    if (!fs.existsSync(dir)) return null;

    let entries: string[];
    try {
      entries = fs.readdirSync(dir);
    } catch {
      return null;
    }

    const candidates: Array<{ sessionName: string; hasContent: boolean; timestamp: number }> = [];
    for (const entry of entries) {
      if (!entry.endsWith('.json')) continue;
      const filePath = path.join(dir, entry);
      const parsed = readJsonFile<DiagramDocument | null>(filePath, null);
      if (!parsed || !Array.isArray(parsed.pages)) continue;

      const sessionName = parsed.sessionName?.trim() || entry.slice(0, -'.json'.length);
      if (!isDiagramSessionName(sessionName)) continue;

      const hasContent = parsed.pages.some(
        (p) => p.source.trim().length > 0 || (Array.isArray(p.revisions) && p.revisions.length > 0),
      );
      let timestamp = Date.parse(parsed.updatedAt) || 0;
      if (!timestamp) {
        try {
          timestamp = fs.statSync(filePath).mtimeMs;
        } catch {
          timestamp = 0;
        }
      }
      candidates.push({ sessionName, hasContent, timestamp });
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      if (a.hasContent !== b.hasContent) return a.hasContent ? -1 : 1;
      return b.timestamp - a.timestamp;
    });
    return candidates[0].sessionName;
  }

  // --- Static Context Delegation ---
  private static defaultContext: DiagramStore | null = null;
  /** The chat a tool call belongs to; wins over `defaultContext` so parallel chats cannot see each other. */
  private static readonly scoped = new AsyncLocalStorage<DiagramStore>();

  /** Run `action` (and everything it awaits) against one chat's store, never the process-wide default. */
  static run<T>(sessionStoreRoot: string, sessionName: string, action: () => T): T {
    return DiagramStore.scoped.run(new DiagramStore(sessionStoreRoot, sessionName), action);
  }

  static setContext(sessionStoreRoot: string, sessionName: string): void {
    DiagramStore.defaultContext = new DiagramStore(sessionStoreRoot, sessionName);
  }

  static clearContext(): void {
    DiagramStore.defaultContext = null;
  }

  static getSessionStoreRoot(): string {
    return DiagramStore.requireContext().sessionStoreRoot;
  }

  private static requireContext(): DiagramStore {
    const scoped = DiagramStore.scoped.getStore();
    if (scoped) return scoped;
    if (!DiagramStore.defaultContext) {
      throw new Error('Diagram store context not configured. Call DiagramStore.setContext() first.');
    }
    return DiagramStore.defaultContext;
  }

  static load(): DiagramDocument {
    return DiagramStore.requireContext().load();
  }

  static save(doc: DiagramDocument): void {
    DiagramStore.requireContext().save(doc);
  }

  static loadForSession(sessionStoreRoot: string, sessionName: string): DiagramDocument {
    return new DiagramStore(sessionStoreRoot, sessionName).load();
  }

  static getPage(doc: DiagramDocument, pageId?: string): DiagramPage {
    const targetId = pageId ?? doc.activePageId;
    const found = doc.pages.find((p) => p.id === targetId);
    return found ?? doc.pages[0];
  }

  static applyPatch(doc: DiagramDocument, patch: DiagramCanvasPatch): DiagramDocument {
    const author = patch.author ?? 'user';
    let pages = [...doc.pages];
    let activePageId = patch.activePageId ?? doc.activePageId;
    let targetPageId = patch.pageId ?? activePageId;

    if (patch.addPage) {
      const id = patch.addPage.id?.trim() || `page-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const existing = pages.find((p) => p.id === id);
      if (existing) {
        targetPageId = existing.id;
        activePageId = existing.id;
      } else {
        const src = patch.addPage.source ?? '';
        const newPage: DiagramPage = {
          ...createEmptyDiagramPage(id, patch.addPage.name),
          source: src,
          diagramType: patch.addPage.diagramType ?? (src ? detectDiagramType(src) : 'other'),
          theme: patch.addPage.theme ?? 'dark',
          look: patch.addPage.look ?? 'classic',
          direction: patch.addPage.direction ?? (src ? detectDiagramDirection(src) : undefined),
          notes: patch.addPage.notes,
          revisions: src.trim()
            ? [{ id: `rev-${randomUUID().slice(0, 8)}`, timestamp: new Date().toISOString(), source: src, author, summary: patch.summary ?? 'Created page' }]
            : [],
        };
        pages.push(newPage);
        targetPageId = newPage.id;
        activePageId = newPage.id;
      }
    }

    if (patch.duplicatePageId) {
      const orig = pages.find((p) => p.id === patch.duplicatePageId);
      if (orig) {
        const copyId = `page-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
        const copy: DiagramPage = {
          ...orig,
          id: copyId,
          name: `${orig.name} (Copy)`,
          revisions: orig.source.trim()
            ? [{ id: `rev-${randomUUID().slice(0, 8)}`, timestamp: new Date().toISOString(), source: orig.source, author, summary: `Duplicated from ${orig.name}` }]
            : [],
        };
        pages.push(copy);
        targetPageId = copy.id;
        activePageId = copy.id;
      }
    }

    if (patch.removePageIds && patch.removePageIds.length > 0) {
      const removeSet = new Set(patch.removePageIds);
      const remaining = pages.filter((p) => !removeSet.has(p.id));
      pages = remaining.length > 0 ? remaining : [createEmptyDiagramPage()];
      if (!pages.some((p) => p.id === activePageId)) {
        activePageId = pages[0].id;
      }
      if (!pages.some((p) => p.id === targetPageId)) {
        targetPageId = activePageId;
      }
    }

    const hasPageUpdates =
      patch.pageName !== undefined ||
      patch.source !== undefined ||
      (patch.searchReplace && patch.searchReplace.length > 0) ||
      patch.theme !== undefined ||
      patch.look !== undefined ||
      patch.direction !== undefined ||
      patch.notes !== undefined;

    if (hasPageUpdates) {
      const target = pages.find((p) => p.id === targetPageId) ?? pages[0];
      let nextSource = target.source;
      if (patch.source !== undefined) {
        nextSource = patch.source;
      } else if (patch.searchReplace && patch.searchReplace.length > 0) {
        nextSource = applySearchReplace(target.source, patch.searchReplace);
      }

      const sourceChanged = nextSource !== target.source;
      const nextType = sourceChanged ? detectDiagramType(nextSource) : target.diagramType;
      const nextDirection =
        patch.direction ?? (sourceChanged ? (detectDiagramDirection(nextSource) ?? target.direction) : target.direction);
      const nextRevisions = sourceChanged
        ? appendRevisionIfChanged(target, nextSource, author, patch.summary)
        : target.revisions;

      pages = pages.map((p) =>
        p.id === target.id
          ? {
              ...p,
              name: patch.pageName ?? p.name,
              source: nextSource,
              diagramType: nextType,
              theme: patch.theme ?? p.theme,
              look: patch.look ?? p.look,
              direction: nextDirection,
              notes: patch.notes ?? p.notes,
              revisions: nextRevisions,
            }
          : p,
      );
    }

    if (!pages.some((p) => p.id === activePageId)) {
      activePageId = pages[0].id;
    }

    return {
      ...doc,
      name: patch.documentName ?? doc.name,
      activePageId,
      pages,
    };
  }

  static restoreRevision(
    doc: DiagramDocument,
    pageId: string | undefined,
    revisionId: string,
  ): DiagramDocument {
    const page = DiagramStore.getPage(doc, pageId);
    const rev = page.revisions.find((r) => r.id === revisionId);
    if (!rev) {
      throw new Error(`Revision not found: ${revisionId}`);
    }
    return DiagramStore.applyPatch(doc, {
      pageId: page.id,
      source: rev.source,
      author: 'user',
      summary: `Restored revision from ${rev.timestamp}`,
    });
  }
}
