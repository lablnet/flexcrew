import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BrowserProfileStore,
  DEFAULT_BROWSER_PROFILE_ID,
  ISOLATED_BROWSER_PROFILE_ID,
} from '../../../src/services/browser/browserProfileStore.js';

describe('BrowserProfileStore', () => {
  const tempDirs: string[] = [];

  function createStore(): { store: BrowserProfileStore; filePath: string } {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'flexcrew-browser-store-test-'));
    tempDirs.push(dir);
    const filePath = path.join(dir, 'store.json');
    return { store: new BrowserProfileStore(filePath), filePath };
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      rmSync(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it('initializes with built-in default (persistent) and isolated (ephemeral) profiles', () => {
    const { store } = createStore();
    const snap = store.getSnapshot();
    expect(snap.activeProfileId).toBe(DEFAULT_BROWSER_PROFILE_ID);
    expect(snap.backendMode).toBe('embedded');
    expect(snap.profiles.map((p) => p.id)).toContain(DEFAULT_BROWSER_PROFILE_ID);
    expect(snap.profiles.map((p) => p.id)).toContain(ISOLATED_BROWSER_PROFILE_ID);
    expect(store.getProfile(DEFAULT_BROWSER_PROFILE_ID)?.persistent).toBe(true);
    expect(store.getProfile(ISOLATED_BROWSER_PROFILE_ID)?.persistent).toBe(false);
  });

  it('creates, switches, persists, and deletes custom profiles while protecting built-ins', () => {
    const { store, filePath } = createStore();
    const work = store.createProfile('Work');
    expect(work.persistent).toBe(true);
    store.setActiveProfile(work.id);
    store.setBackendMode('chrome-extension');

    const reloaded = new BrowserProfileStore(filePath);
    expect(reloaded.getActiveProfile().id).toBe(work.id);
    expect(reloaded.getBackendMode()).toBe('chrome-extension');

    expect(() => reloaded.deleteProfile(DEFAULT_BROWSER_PROFILE_ID)).toThrow();
    expect(() => reloaded.deleteProfile(ISOLATED_BROWSER_PROFILE_ID)).toThrow();

    const afterDelete = reloaded.deleteProfile(work.id);
    expect(afterDelete.activeProfileId).toBe(DEFAULT_BROWSER_PROFILE_ID);
    expect(afterDelete.profiles.some((p) => p.id === work.id)).toBe(false);
  });

  it('manages bookmarks, history, and ranked autocomplete', () => {
    const { store } = createStore();
    const id = DEFAULT_BROWSER_PROFILE_ID;
    store.addBookmark(id, 'https://github.com/lablnet', 'GitHub Profile', 'Dev');
    store.recordHistoryVisit(id, 'https://docs.python.org/3/', 'Python Docs');
    store.recordHistoryVisit(id, 'https://github.com/lablnet/flexcrew', 'FlexCrew Repo');
    store.recordHistoryVisit(id, 'https://github.com/lablnet/flexcrew', 'FlexCrew Repo');

    const suggestions = store.autocomplete(id, 'github');
    expect(suggestions).toHaveLength(2);
    expect(suggestions[0].kind).toBe('bookmark');
    expect(suggestions[0].url).toBe('https://github.com/lablnet');
    expect(suggestions[1].kind).toBe('history');
    expect(suggestions[1].visitCount).toBe(2);

    const removed = store.removeBookmark(id, 'https://github.com/lablnet');
    expect(removed.bookmarks).toHaveLength(0);
    const cleared = store.clearHistory(id);
    expect(cleared.historyCount).toBe(0);
  });

  it('keeps bookmarks and history separate per profile and deletes them with the profile', () => {
    const { store } = createStore();
    const work = store.createProfile('Work');
    store.addBookmark(DEFAULT_BROWSER_PROFILE_ID, 'https://home.example.com', 'Home');
    store.addBookmark(work.id, 'https://work.example.com', 'Work');
    store.recordHistoryVisit(work.id, 'https://work.example.com/wiki', 'Wiki');
    store.mergeHistory(work.id, [
      { url: 'https://jira.example.com', title: 'Jira', visitCount: 3, lastVisitedAt: 1 },
    ]);

    expect(store.getSnapshot().bookmarks.map((b) => b.title)).toEqual(['Home']);
    expect(store.getSnapshot().historyCount).toBe(0);
    const workSnap = store.getSnapshot(work.id);
    expect(workSnap.scopeProfileId).toBe(work.id);
    expect(workSnap.bookmarks.map((b) => b.title)).toEqual(['Work']);
    expect(workSnap.historyCount).toBe(2);
    expect(store.autocomplete(DEFAULT_BROWSER_PROFILE_ID, 'work')).toHaveLength(0);

    // Clearing one profile's history leaves others alone.
    store.recordHistoryVisit(DEFAULT_BROWSER_PROFILE_ID, 'https://home.example.com/a', 'A');
    store.clearHistory(work.id);
    expect(store.getSnapshot().historyCount).toBe(1);

    store.deleteProfile(work.id);
    expect(store.getSnapshot(work.id).scopeProfileId).toBe(DEFAULT_BROWSER_PROFILE_ID);
    expect(store.autocomplete(work.id, 'work')).toHaveLength(0);
    expect(() => store.addBookmark('missing', 'https://x.example.com')).toThrow();
  });

  it('assigns bookmarks and history saved before profile scoping to the Default profile', () => {
    const { filePath } = createStore();
    writeFileSync(
      filePath,
      JSON.stringify({
        version: 1,
        bookmarks: [
          { id: 'b1', title: 'Old', url: 'https://old.example.com/', folder: '', createdAt: 1 },
        ],
        history: [
          { url: 'https://old.example.com/', title: 'Old', visitCount: 2, lastVisitedAt: 1 },
        ],
      })
    );
    const store = new BrowserProfileStore(filePath);
    const snap = store.getSnapshot(DEFAULT_BROWSER_PROFILE_ID);
    expect(snap.bookmarks.map((b) => b.title)).toEqual(['Old']);
    expect(snap.historyCount).toBe(1);
    expect(store.getSnapshot(ISOLATED_BROWSER_PROFILE_ID).bookmarks).toHaveLength(0);
  });

  it('stores and evaluates per-site agent permissions', () => {
    const { store } = createStore();
    store.setSitePermission('bank.com', 'block');
    store.setSitePermission('docs.bank.com', 'allow');
    store.setSitePermission('https://mail.google.com/inbox', 'ask');

    expect(store.evaluatePermission('https://online.bank.com/transfer').policy).toBe('block');
    expect(store.evaluatePermission('https://docs.bank.com/api').policy).toBe('allow');
    expect(store.evaluatePermission('https://mail.google.com/mail/u/0').policy).toBe('ask');
    expect(store.evaluatePermission('https://example.com').policy).toBe('allow');

    store.removeSitePermission('bank.com');
    expect(store.evaluatePermission('https://online.bank.com/transfer').policy).toBe('allow');
  });

  it('keeps valid entries when parts of store.json are invalid', () => {
    const { filePath } = createStore();
    writeFileSync(
      filePath,
      JSON.stringify({
        version: 1,
        activeProfileId: '../evil',
        backendMode: 'warp-drive',
        profiles: [
          { id: 'prof_abc', name: 'Work', persistent: true, createdAt: 1, lastUsedAt: 1 },
          { id: '../escape', name: 'Bad', persistent: true, createdAt: 1, lastUsedAt: 1 },
          { id: 'prof_abc', name: 'Dup', persistent: true, createdAt: 1, lastUsedAt: 1 },
        ],
        bookmarks: [
          { id: 'b1', title: 'Good', url: 'https://good.example/', folder: '', createdAt: 1 },
          { id: 'b2', title: 'Bad', url: 'not a url', folder: '', createdAt: -5 },
        ],
        history: 'oops',
        sitePermissions: [
          { pattern: 'bank.com', policy: 'block', updatedAt: 1 },
          { pattern: 'x.com', policy: 'maybe', updatedAt: 1 },
        ],
      })
    );
    const store = new BrowserProfileStore(filePath);
    const snap = store.getSnapshot();
    expect(snap.activeProfileId).toBe(DEFAULT_BROWSER_PROFILE_ID);
    expect(snap.backendMode).toBe('embedded');
    expect(snap.profiles.map((p) => p.id)).toEqual([
      DEFAULT_BROWSER_PROFILE_ID,
      ISOLATED_BROWSER_PROFILE_ID,
      'prof_abc',
    ]);
    expect(snap.bookmarks.map((b) => b.title)).toEqual(['Good']);
    expect(snap.historyCount).toBe(0);
    expect(snap.sitePermissions.map((r) => r.pattern)).toEqual(['bank.com']);
    expect(store.evaluatePermission('https://bank.com').policy).toBe('block');
  });

  it('moves an unparseable store.json aside before starting empty', () => {
    const { store, filePath } = createStore();
    writeFileSync(filePath, '{ not json');
    expect(store.getSnapshot().sitePermissions).toEqual([]);
    const dir = path.dirname(filePath);
    const corrupt = readdirSync(dir).filter((f) => f.startsWith('store.json.corrupt-'));
    expect(corrupt).toHaveLength(1);
    expect(readFileSync(path.join(dir, corrupt[0]), 'utf8')).toBe('{ not json');
  });

  it('leaves the cache unchanged and removes the temp file when saving fails', () => {
    const { store, filePath } = createStore();
    store.setSitePermission('bank.com', 'block');
    // A directory at the store path makes the final rename fail after the temp write.
    rmSync(filePath);
    mkdirSync(path.join(filePath, 'occupied'), { recursive: true });

    expect(() => store.setSitePermission('bank.com', 'allow')).toThrow();
    expect(() => store.createProfile('Work')).toThrow();
    expect(store.evaluatePermission('https://bank.com').policy).toBe('block');
    expect(store.getSnapshot().profiles).toHaveLength(2);
    expect(readdirSync(path.dirname(filePath)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('fails when the store directory cannot be created, without touching the cache', () => {
    const { filePath } = createStore();
    writeFileSync(filePath, '{}');
    const store = new BrowserProfileStore(path.join(filePath, 'nested', 'store.json'));
    expect(() => store.addBookmark(DEFAULT_BROWSER_PROFILE_ID, 'https://a.example/')).toThrow();
    expect(store.getSnapshot().bookmarks).toEqual([]);
  });

  it('validates policies and returns profile clones', () => {
    const { store } = createStore();
    expect(() => store.setSitePermission('bank.com', 'maybe' as never)).toThrow();
    expect(store.getSnapshot().sitePermissions).toEqual([]);

    store.getProfile(DEFAULT_BROWSER_PROFILE_ID)!.name = 'Mutated';
    store.getActiveProfile().name = 'Mutated';
    expect(store.getProfile(DEFAULT_BROWSER_PROFILE_ID)?.name).toBe('Default (Persistent)');
  });

  it('sanitizes imported timestamps and visit counts', () => {
    const { store, filePath } = createStore();
    const id = DEFAULT_BROWSER_PROFILE_ID;
    store.mergeBookmarks(id, [
      { id: 'x', title: 'A', url: 'https://a.example/', folder: '', createdAt: Number.NaN },
      { id: 'y', title: 'B', url: 'https://b.example/', folder: '', createdAt: 12.7 },
    ]);
    store.mergeHistory(id, [
      { url: 'https://h.example/', title: 'H', visitCount: -3, lastVisitedAt: Number.NaN },
      { url: 'https://h.example/', title: 'H', visitCount: Number.NaN, lastVisitedAt: -1 },
    ]);
    // Everything written must survive a strict reload.
    const reloaded = new BrowserProfileStore(filePath);
    const bookmarks = reloaded.getSnapshot().bookmarks;
    expect(bookmarks).toHaveLength(2);
    expect(bookmarks.find((b) => b.title === 'A')!.createdAt).toBeGreaterThan(0);
    expect(bookmarks.find((b) => b.title === 'B')!.createdAt).toBe(12);
    expect(reloaded.getSnapshot().historyCount).toBe(1);
    expect(reloaded.autocomplete(id, 'h.example')[0].visitCount).toBe(1);
  });

  it('removes bookmarks by un-normalized URL', () => {
    const { store } = createStore();
    store.addBookmark(DEFAULT_BROWSER_PROFILE_ID, 'https://Example.com', 'Ex');
    expect(store.removeBookmark(DEFAULT_BROWSER_PROFILE_ID, 'https://example.com').bookmarks).toEqual([]);
  });
});
