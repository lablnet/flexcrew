import { createElement } from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CodeIndexStatus, SymbolHit } from '@flexcrew/core/services/codeIndex/types.js';
import { NO_FILTERS, controls, coverageRows, problemsView, stateView } from '../../../lib/codeIndexView.js';
import { IndexActions } from './IndexActions.js';
import { IndexHeader } from './IndexHeader.js';
import { IndexProblems } from './IndexProblems.js';
import { IndexStats } from './IndexStats.js';
import { LanguageCoverage } from './LanguageCoverage.js';
import { SymbolSearch } from './SymbolSearch.js';

// The UI barrel starts the theme controller, which needs a document; only its dialog is used here, and it is closed.
vi.mock('@flexcrew/ui', () => ({ AppDialog: ({ open, children }: { open: boolean; children: unknown }) => (open ? children : null) }));

const status = (extra: Partial<CodeIndexStatus> = {}): CodeIndexStatus => ({
  root: '/work/a/very/long/project/folder/name', enabled: true, globalEnabled: true, projectEnabled: true, state: 'ready', files: 2481, symbols: 13730, processed: 2481, total: 2481,
  skipped: 0, failed: 0, problems: [], diskBytes: 26_700_000,
  languages: [{ id: 'typescript', name: 'TypeScript', files: 2100, symbols: 13000, parser: 'typescript' }, { id: 'swift', name: 'Swift', files: 8, symbols: 30, parser: 'structural' }], ...extra,
});
const html = (element: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(element);
const noop = () => undefined;

describe('the index card', () => {
  const header = (s: CodeIndexStatus, toggleDisabled = false) => html(createElement(IndexHeader, { status: s, view: stateView(s), updated: 'Updated just now', toggleDisabled, onToggle: noop }));

  it('names the state, the folder and when it was updated, and the folder can be read whole on hover', () => {
    const markup = header(status());
    expect(markup).toContain('Code index');
    expect(markup).toContain('data-state="ready"');
    expect(markup).toContain('Ready');
    expect(markup).toContain('title="/work/a/very/long/project/folder/name"');
    expect(markup).toContain('Updated just now');
    expect(markup).toContain('aria-label="Use indexing for this project"');
    expect(markup).not.toContain('role="progressbar"');
  });

  it('shows progress while indexing and no update time', () => {
    const markup = header(status({ state: 'indexing', processed: 500, total: 2000 }));
    expect(markup).toContain('role="progressbar"');
    expect(markup).toContain('aria-valuenow="25"');
    expect(markup).toContain('500 of 2,000 files');
    expect(markup).not.toContain('Updated just now');
  });

  it('says an error as an alert, and sends the user to Settings when indexing is off there', () => {
    expect(header(status({ state: 'error', error: 'The parser cannot start' }))).toContain('role="alert"');
    const off = header(status({ globalEnabled: false, enabled: false, state: 'disabled' }), true);
    expect(off).toContain('Off in Settings');
    expect(off).toContain('Open indexing settings');
    expect(off).toMatch(/disabled=""/);
    expect(header(status())).not.toMatch(/disabled=""/);
  });

  it('shows the three numbers', () => {
    const markup = html(createElement(IndexStats, { status: status() }));
    expect(markup).toContain('2,481');
    expect(markup).toContain('13,730');
    expect(markup).toContain('25.5 MB');
    expect(html(createElement(IndexStats, { status: status({ diskBytes: undefined }) }))).toContain('—');
  });
});

describe('language coverage', () => {
  it('shows each language with its files and a Full or Basic label that explains itself', () => {
    const markup = html(createElement(LanguageCoverage, { rows: coverageRows(status().languages) }));
    expect(markup).toContain('TypeScript');
    expect(markup).toContain('2,100');
    expect(markup).toContain('Full');
    expect(markup).toContain('Basic');
    expect(markup).toContain('may be missing');
    expect(markup).toContain('truncate');
  });

  it('draws nothing for an empty index', () => {
    expect(html(createElement(LanguageCoverage, { rows: [] }))).toBe('');
  });
});

describe('files that were not read', () => {
  it('is not drawn when everything was read', () => {
    expect(html(createElement(IndexProblems, { view: problemsView(status()) }))).toBe('');
  });

  it('lists each file with its reason, and counts those it does not list', () => {
    const markup = html(createElement(IndexProblems, { view: problemsView(status({ skipped: 60, failed: 1, problems: [{ path: 'a/huge.ts', reason: 'too-large' }, { path: 'b/slow.py', reason: 'parse-failed', detail: 'the parser timed out' }] })) }));
    expect(markup).toContain('60 files skipped, 1 could not be parsed');
    expect(markup).toContain('a/huge.ts');
    expect(markup).toContain('Too large (over 1 MB)');
    expect(markup).toContain('Could not be parsed: the parser timed out');
    expect(markup).toContain('and 59 more');
  });
});

describe('searching', () => {
  const hit: SymbolHit = { id: 'a1', name: 'MessageQueue.push', kind: 'function', language: 'typescript', path: 'src/queue.ts', line: 12, endLine: 20, signature: 'push(item: T): void', exported: true };
  const search = (extra: Partial<Parameters<typeof SymbolSearch>[0]> = {}) => html(createElement(SymbolSearch, { status: status(), canSearch: true, filters: NO_FILTERS, hits: [], searching: false, failed: false, onChange: noop, onOpen: noop, ...extra }));

  it('offers the box, every kind, the languages of the project and the exported switch', () => {
    const markup = search();
    expect(markup).toContain('aria-label="Find a symbol"');
    for (const label of ['All', 'Functions', 'Classes', 'Interfaces', 'Types', 'Enums', 'Variables']) expect(markup).toContain(`>${label}</button>`);
    expect(markup).toContain('>TypeScript</option>');
    expect(markup).toContain('>Swift</option>');
    expect(markup).toContain('Exported only');
    expect(markup).toContain('Type at least two letters');
  });

  it('marks the kind that is chosen, and is off while there is nothing to search', () => {
    expect(search({ filters: { ...NO_FILTERS, kind: 'class' } })).toMatch(/aria-pressed="true"[^>]*>Classes<\/button>/);
    const off = search({ canSearch: false });
    expect(off).toContain('Search is available once the index is ready');
    expect(off).toMatch(/disabled=""/);
    expect(search()).not.toMatch(/disabled=""/);
  });

  it('lists matches with name, kind and place, and each is a button', () => {
    const markup = search({ filters: { ...NO_FILTERS, query: 'push' }, hits: [hit] });
    expect(markup).toContain('MessageQueue.push');
    expect(markup).toContain('>Function</span>');
    expect(markup).toContain('src/queue.ts:12');
    expect(markup).toContain('<button');
    expect(markup).toContain('aria-label="Matching symbols"');
  });

  it('says so when nothing matches, or when the search failed', () => {
    expect(search({ filters: { ...NO_FILTERS, query: 'zzz' } })).toContain('No symbol matches');
    expect(search({ filters: { ...NO_FILTERS, query: 'zzz' }, failed: true })).toContain('The search failed');
  });
});

describe('actions', () => {
  it('has Rebuild and Delete, disabled as the controls say', () => {
    const ready = html(createElement(IndexActions, { controls: controls(status(), false), onRebuild: vi.fn(), onDelete: vi.fn() }));
    expect(ready).toContain('Rebuild index');
    expect(ready).toContain('Delete index');
    expect(ready).not.toMatch(/disabled=""/);
    const busy = html(createElement(IndexActions, { controls: controls(status({ state: 'indexing' }), false), onRebuild: noop, onDelete: noop }));
    expect(busy).toMatch(/disabled=""[^>]*>Rebuild index/);
    expect(busy).not.toMatch(/disabled=""[^>]*>Delete index/);
  });
});

describe('the pane follows the theme', () => {
  it('uses theme colours and sizes only, never a fixed colour', () => {
    const folder = new URL('.', import.meta.url);
    for (const file of readdirSync(folder).filter(name => name.endsWith('.tsx'))) {
      const source = readFileSync(new URL(file, folder), 'utf8');
      expect(source, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source, file).not.toMatch(/rgba?\(/);
    }
  });
});
