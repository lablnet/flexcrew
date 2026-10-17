import { describe, expect, it } from 'vitest';
import type { CodeIndexStatus, LanguageCoverage } from '@flexcrew/core/services/codeIndex/types.js';
import { NO_FILTERS, PAGE_SIZE, absolutePath, browseRequest, isBrowsing, pageView, controls, coverageRows, formatBytes, hitLocation, problemRows, problemSummary, progressPercent, searchHint, searchRequest, stateView, updatedText } from './codeIndexView.js';

const status = (extra: Partial<CodeIndexStatus> = {}): CodeIndexStatus => ({
  root: '/work/app', enabled: true, globalEnabled: true, projectEnabled: true, state: 'ready', files: 10, symbols: 100, processed: 10, total: 10, skipped: 0, failed: 0, problems: [], languages: [], ...extra,
});

describe('the state of the index', () => {
  it('says why it is off before anything else', () => {
    expect(stateView(status({ state: 'unsupported' }))).toMatchObject({ label: 'Not available', tone: 'muted' });
    expect(stateView(status({ globalEnabled: false, enabled: false, state: 'disabled' }))).toMatchObject({ label: 'Off in Settings', tone: 'muted' });
    expect(stateView(status({ projectEnabled: false, enabled: false, state: 'disabled' }))).toMatchObject({ label: 'Paused', tone: 'muted' });
  });

  it('shows an error with its message, progress with its count, and ready as good', () => {
    expect(stateView(status({ state: 'error', error: 'The parser cannot start' }))).toEqual({ label: 'Error', tone: 'bad', detail: 'The parser cannot start' });
    expect(stateView(status({ state: 'indexing', processed: 1200, total: 2500 }))).toEqual({ label: 'Indexing', tone: 'busy', detail: '1,200 of 2,500 files' });
    expect(stateView(status({ state: 'indexing', processed: 0, total: 0 }))).toMatchObject({ label: 'Indexing', detail: 'Looking for files' });
    expect(stateView(status())).toEqual({ label: 'Ready', tone: 'good' });
    expect(stateView(status({ state: 'idle' }))).toMatchObject({ label: 'Starting', tone: 'busy' });
  });

  it('works out progress only while a pass runs', () => {
    expect(progressPercent(status({ state: 'indexing', processed: 25, total: 100 }))).toBe(25);
    expect(progressPercent(status({ state: 'indexing', processed: 0, total: 0 }))).toBeUndefined();
    expect(progressPercent(status())).toBeUndefined();
    expect(progressPercent(status({ state: 'indexing', processed: 9, total: 3 }))).toBe(100);
  });
});

describe('numbers and times', () => {
  it.each([[undefined, '—'], [0, '0 B'], [900, '900 B'], [2048, '2.0 KB'], [1_572_864, '1.5 MB'], [26_700_000, '25.5 MB'], [250 * 1024 * 1024, '250 MB'], [5 * 1024 ** 3, '5.0 GB'], [3 * 1024 ** 4, '3072 GB']])('formats %s as %s', (bytes, text) => expect(formatBytes(bytes)).toBe(text));

  it('says how long ago, in the largest sensible unit', () => {
    const now = Date.parse('2026-12-03T12:00:00Z');
    const ago = (seconds: number) => updatedText(new Date(now - seconds * 1000).toISOString(), now);
    expect([ago(0), ago(4), ago(30), ago(60), ago(600), ago(7200), ago(172_800)]).toEqual(['Updated just now', 'Updated just now', 'Updated 30 s ago', 'Updated 1 min ago', 'Updated 10 min ago', 'Updated 2 h ago', 'Updated 2 d ago']);
    expect(updatedText(undefined, now)).toBe('');
    expect(updatedText('not a date', now)).toBe('');
    expect(updatedText(new Date(now + 5000).toISOString(), now)).toBe('Updated just now');
  });
});

describe('language coverage', () => {
  const languages: LanguageCoverage[] = [
    { id: 'typescript', name: 'TypeScript', files: 75, symbols: 900, parser: 'typescript' }, { id: 'python', name: 'Python', files: 20, symbols: 200, parser: 'tree-sitter' }, { id: 'swift', name: 'Swift', files: 5, symbols: 30, parser: 'structural' },
  ];

  it('gives each language its share of the files and a plain quality label', () => {
    const rows = coverageRows(languages);
    expect(rows.map(row => [row.name, row.share, row.qualityLabel, row.quality])).toEqual([['TypeScript', 0.75, 'Full', 'full'], ['Python', 0.2, 'Full', 'full'], ['Swift', 0.05, 'Basic', 'basic']]);
    expect(rows[2]!.qualityHint).toContain('may be missing');
    expect(rows[0]!.qualityHint).toContain('complete');
  });

  it('has no rows and no division by zero for an empty index', () => {
    expect(coverageRows([])).toEqual([]);
    expect(coverageRows([{ id: 'go', name: 'Go', files: 0, symbols: 0, parser: 'tree-sitter' }])[0]!.share).toBe(0);
  });
});

describe('files that were not read', () => {
  it('names the reason in plain words and tells a skipped file from a failed one', () => {
    expect(problemRows([{ path: 'a.ts', reason: 'too-large' }, { path: 'b.py', reason: 'parse-failed', detail: 'the parser timed out' }, { path: 'c.c', reason: 'binary' }, { path: 'd.go', reason: 'unreadable' }])).toEqual([
      { path: 'a.ts', reason: 'Too large (over 1 MB)', detail: undefined, kind: 'skipped' },
      { path: 'b.py', reason: 'Could not be parsed', detail: 'the parser timed out', kind: 'failed' },
      { path: 'c.c', reason: 'Not text', detail: undefined, kind: 'skipped' },
      { path: 'd.go', reason: 'Could not be read', detail: undefined, kind: 'skipped' },
    ]);
  });

  it('summarizes both counts, or says nothing', () => {
    expect(problemSummary({ skipped: 14, failed: 2 })).toBe('14 files skipped, 2 could not be parsed');
    expect(problemSummary({ skipped: 1, failed: 0 })).toBe('1 file skipped');
    expect(problemSummary({ skipped: 0, failed: 3 })).toBe('3 could not be parsed');
    expect(problemSummary({ skipped: 0, failed: 0 })).toBe('');
    expect(problemSummary({ skipped: 1500, failed: 0 })).toBe('1,500 files skipped');
  });
});

describe('what may be pressed', () => {
  it('lets a ready, enabled index be rebuilt and searched', () => {
    expect(controls(status(), false)).toEqual({ toggleDisabled: false, rebuildDisabled: false, deleteDisabled: false, canSearch: true });
  });

  it('holds everything while a request runs, and a rebuild while indexing', () => {
    expect(controls(status(), true)).toEqual({ toggleDisabled: true, rebuildDisabled: true, deleteDisabled: true, canSearch: true });
    expect(controls(status({ state: 'indexing' }), false)).toMatchObject({ rebuildDisabled: true, deleteDisabled: false, canSearch: false });
  });

  it('cannot turn indexing on when Settings has it off, and cannot search a disabled or empty index', () => {
    expect(controls(status({ globalEnabled: false, enabled: false, state: 'disabled' }), false)).toEqual({ toggleDisabled: true, rebuildDisabled: true, deleteDisabled: false, canSearch: false });
    expect(controls(status({ symbols: 0 }), false).canSearch).toBe(false);
    expect(controls(status({ state: 'unsupported', enabled: false }), false)).toEqual({ toggleDisabled: true, rebuildDisabled: true, deleteDisabled: true, canSearch: false });
  });
});

describe('searching symbols', () => {
  it('sends nothing for fewer than two letters, and only the filters that are set', () => {
    expect(searchRequest(NO_FILTERS)).toBeUndefined();
    expect(searchRequest({ ...NO_FILTERS, query: ' a ' })).toBeUndefined();
    expect(searchRequest({ ...NO_FILTERS, query: ' pauseQueue ' })).toEqual({ query: 'pauseQueue' });
    expect(searchRequest({ query: 'queue', kind: 'class', language: 'python', exportedOnly: true })).toEqual({ query: 'queue', categories: ['class'], languages: ['python'], exportedOnly: true });
  });

  it('shows where a symbol is and opens its file by absolute path', () => {
    expect(hitLocation({ path: 'src/a.ts', line: 12 })).toBe('src/a.ts:12');
    expect(absolutePath('/work/app/', 'src/a.ts')).toBe('/work/app/src/a.ts');
    expect(absolutePath('C:\\work\\app', 'src/a.ts')).toBe('C:\\work\\app\\src\\a.ts');
  });

  it('says what to do under the box', () => {
    const base = { canSearch: true, typed: 'queue', searching: false, results: 3, failed: false };
    expect(searchHint({ ...base, canSearch: false })).toContain('once the index is ready');
    expect(searchHint({ ...base, typed: 'q', results: 0 })).toContain('at least two letters');
    // While listing, the symbols on screen are the answer: nothing needs saying.
    expect(searchHint({ ...base, typed: '', results: 20 })).toBe('');
    expect(searchHint({ ...base, searching: true })).toBe('Searching…');
    expect(searchHint({ ...base, failed: true })).toContain('failed');
    expect(searchHint({ ...base, results: 0 })).toContain('No symbol matches');
    expect(searchHint(base)).toBe('');
  });

  it('lists the project a page at a time while nothing searchable is typed', () => {
    expect(isBrowsing(NO_FILTERS)).toBe(true);
    expect(isBrowsing({ ...NO_FILTERS, query: ' a ' })).toBe(true);
    expect(isBrowsing({ ...NO_FILTERS, query: 'ab' })).toBe(false);
    expect(browseRequest(NO_FILTERS, 0)).toEqual({ query: '', limit: PAGE_SIZE, offset: 0 });
    expect(browseRequest({ query: '', kind: 'class', language: 'python', exportedOnly: true }, 2)).toEqual({ query: '', limit: PAGE_SIZE, offset: 2 * PAGE_SIZE, categories: ['class'], languages: ['python'], exportedOnly: true });
    expect(browseRequest(NO_FILTERS, -3).offset).toBe(0);
  });

  it('says which symbols a page holds and whether there are more', () => {
    expect(pageView(0, 20, 118)).toEqual({ label: '1–20 of 118', pages: 6, hasPrevious: false, hasNext: true });
    expect(pageView(5, 18, 118)).toEqual({ label: '101–118 of 118', pages: 6, hasPrevious: true, hasNext: false });
    expect(pageView(0, 0, 0)).toEqual({ label: '0 symbols', pages: 1, hasPrevious: false, hasNext: false });
    expect(pageView(0, 20, 20).hasNext).toBe(false);
  });
});
