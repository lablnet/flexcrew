import type { CodeIndexStatus, IndexProblem, LanguageCoverage, SymbolHit, SymbolSearchInput } from '@flexcrew/core/services/codeIndex/types.js';
import type { SymbolCategory } from '@flexcrew/core/services/codeIndex/catalog/symbolKinds.js';

/** What the project pane says about the code index, worked out from the status. No React, no IPC. */

export type Tone = 'good' | 'busy' | 'muted' | 'warn' | 'bad';

export interface StateView {
  label: string;
  tone: Tone;
  /** A second line under the label, when there is something to add. */
  detail?: string;
}

/** The one word the pill shows, and why. The reasons it can be off come first: they explain everything below. */
export function stateView(status: CodeIndexStatus): StateView {
  if (status.state === 'unsupported') return { label: 'Not available', tone: 'muted', detail: 'Remote projects use ordinary search.' };
  if (status.globalEnabled === false) return { label: 'Off in Settings', tone: 'muted', detail: 'Code indexing is turned off for every project.' };
  if (!status.projectEnabled) return { label: 'Paused', tone: 'muted', detail: 'Indexing is paused for this project.' };
  if (status.state === 'error') return { label: 'Error', tone: 'bad', detail: status.error };
  if (status.state === 'indexing') return { label: 'Indexing', tone: 'busy', detail: status.total ? `${status.processed.toLocaleString()} of ${status.total.toLocaleString()} files` : 'Looking for files' };
  if (status.state === 'ready') return { label: 'Ready', tone: 'good' };
  return { label: 'Starting', tone: 'busy', detail: 'The index starts when the project is used.' };
}

/** How far a pass has got, 0 to 100, or undefined when there is no pass or it cannot say. */
export function progressPercent(status: CodeIndexStatus): number | undefined {
  if (status.state !== 'indexing' || !status.total) return undefined;
  return Math.max(0, Math.min(100, Math.round(100 * status.processed / status.total)));
}

export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** "Updated 3 min ago", or nothing before the first pass finished. */
export function updatedText(iso: string | undefined, now: number): string {
  if (!iso) return '';
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (Number.isNaN(seconds)) return '';
  if (seconds < 5) return 'Updated just now';
  if (seconds < 60) return `Updated ${seconds} s ago`;
  if (seconds < 3600) return `Updated ${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `Updated ${Math.floor(seconds / 3600)} h ago`;
  return `Updated ${Math.floor(seconds / 86_400)} d ago`;
}

export interface CoverageRow {
  id: string;
  name: string;
  files: number;
  symbols: number;
  /** This language's share of all indexed files, 0 to 1, for the bar. */
  share: number;
  /** Bar width percentage (2..100) precomputed for presentational rendering. */
  widthPercent: number;
  quality: 'full' | 'basic';
  qualityLabel: string;
  /** Plain words for the label: what was used to read the language. */
  qualityHint: string;
}

const QUALITY_HINT: Record<LanguageCoverage['parser'], string> = {
  typescript: 'Read with the TypeScript compiler. Declarations are complete.',
  'tree-sitter': "Read with the language's own grammar. Declarations are complete.",
  structural: 'Read with a simpler built-in parser. Some declarations may be missing; ordinary search still finds them.',
};

export function coverageRows(languages: readonly LanguageCoverage[]): CoverageRow[] {
  const total = languages.reduce((sum, language) => sum + language.files, 0);
  return languages.map(language => {
    const share = total ? language.files / total : 0;
    return {
      id: language.id, name: language.name, files: language.files, symbols: language.symbols,
      share,
      widthPercent: Math.max(2, Math.round(share * 100)),
      quality: language.parser === 'structural' ? 'basic' : 'full',
      qualityLabel: language.parser === 'structural' ? 'Basic' : 'Full',
      qualityHint: QUALITY_HINT[language.parser],
    };
  });
}

const REASON_LABEL: Record<IndexProblem['reason'], string> = {
  'too-large': 'Too large (over 1 MB)',
  binary: 'Not text',
  unreadable: 'Could not be read',
  'parse-failed': 'Could not be parsed',
};

export interface ProblemRow {
  path: string;
  reason: string;
  detail?: string;
  /** A parse failure is a fault of the parser; the others are the file's. */
  kind: 'skipped' | 'failed';
}

export function problemRows(problems: readonly IndexProblem[]): ProblemRow[] {
  return problems.map(problem => ({ path: problem.path, reason: REASON_LABEL[problem.reason], detail: problem.detail, kind: problem.reason === 'parse-failed' ? 'failed' : 'skipped' }));
}

/** "14 files skipped, 2 could not be parsed", or nothing when everything was read. */
export function problemSummary(status: Pick<CodeIndexStatus, 'skipped' | 'failed'>): string {
  const parts: string[] = [];
  if (status.skipped) parts.push(`${status.skipped.toLocaleString()} ${status.skipped === 1 ? 'file' : 'files'} skipped`);
  if (status.failed) parts.push(`${status.failed.toLocaleString()} could not be parsed`);
  return parts.join(', ');
}

export interface ProblemsView {
  summary: string;
  rows: ProblemRow[];
  hidden: number;
}

/** Precomputed view model for `IndexProblems`, or null when every file was read cleanly. */
export function problemsView(status: Pick<CodeIndexStatus, 'skipped' | 'failed' | 'problems'>): ProblemsView | null {
  const summary = problemSummary(status);
  if (!summary) return null;
  const rows = problemRows(status.problems);
  return { summary, rows, hidden: Math.max(0, status.skipped + status.failed - rows.length) };
}

/** What the user may press, given the status and whether a request is already running. */
export interface Controls {
  toggleDisabled: boolean;
  rebuildDisabled: boolean;
  deleteDisabled: boolean;
  /** Searching needs a ready index that is on. */
  canSearch: boolean;
}

export function controls(status: CodeIndexStatus, busy: boolean): Controls {
  const unavailable = status.state === 'unsupported';
  return {
    toggleDisabled: busy || status.globalEnabled === false || unavailable,
    rebuildDisabled: busy || !status.enabled || status.state === 'indexing' || unavailable,
    deleteDisabled: busy || unavailable,
    canSearch: status.enabled && status.state === 'ready' && status.symbols > 0,
  };
}

export const KIND_FILTERS: ReadonlyArray<{ id: SymbolCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' }, { id: 'function', label: 'Functions' }, { id: 'class', label: 'Classes' },
  { id: 'interface', label: 'Interfaces' }, { id: 'type', label: 'Types' }, { id: 'enum', label: 'Enums' }, { id: 'variable', label: 'Variables' },
];

export const KIND_LABEL: Record<SymbolCategory, string> = { function: 'Function', class: 'Class', interface: 'Interface', enum: 'Enum', type: 'Type', variable: 'Variable', module: 'Module' };

export const SEARCH_DEBOUNCE_MS = 200;

export interface SearchFilters {
  query: string;
  kind: SymbolCategory | 'all';
  /** A language id, or all. */
  language: string;
  exportedOnly: boolean;
}

export const NO_FILTERS: SearchFilters = { query: '', kind: 'all', language: 'all', exportedOnly: false };

/** Shortest text that is searched for; anything shorter lists the project's symbols instead. */
export const MIN_QUERY_LENGTH = 2;
/** Symbols listed per page when browsing. */
export const PAGE_SIZE = 20;

const filterFields = (filters: SearchFilters): Omit<SymbolSearchInput, 'query'> => ({
  ...(filters.kind !== 'all' ? { categories: [filters.kind] } : {}),
  ...(filters.language !== 'all' ? { languages: [filters.language] } : {}),
  ...(filters.exportedOnly ? { exportedOnly: true } : {}),
});

/** True while nothing searchable is typed: the pane then lists every symbol, a page at a time. */
export function isBrowsing(filters: SearchFilters): boolean {
  return filters.query.trim().length < MIN_QUERY_LENGTH;
}

/** The request to send for what the user has typed, or undefined while there is nothing to search for. */
export function searchRequest(filters: SearchFilters): SymbolSearchInput | undefined {
  const query = filters.query.trim();
  if (query.length < MIN_QUERY_LENGTH) return undefined;
  return { query, ...filterFields(filters) };
}

/** The request for one page of the listing (zero-based `page`), with the same filters as a search. */
export function browseRequest(filters: SearchFilters, page: number): SymbolSearchInput {
  return { query: '', limit: PAGE_SIZE, offset: Math.max(0, Math.floor(page)) * PAGE_SIZE, ...filterFields(filters) };
}

export interface PageView {
  /** "21–40 of 118", or "0 symbols". */
  label: string;
  pages: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

/** What the pager shows for a zero-based page of `shown` symbols out of `total`. */
export function pageView(page: number, shown: number, total: number): PageView {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const first = page * PAGE_SIZE + 1;
  return {
    label: total === 0 || shown === 0 ? `${total} symbols` : `${first}–${first + shown - 1} of ${total}`,
    pages,
    hasPrevious: page > 0,
    hasNext: (page + 1) * PAGE_SIZE < total,
  };
}

export function hitLocation(hit: Pick<SymbolHit, 'path' | 'line'>): string {
  return `${hit.path}:${hit.line}`;
}

export { absolutePath } from './projectPaths.js';

/** What to say under the search box. */
export function searchHint(input: { canSearch: boolean; typed: string; searching: boolean; results: number; failed: boolean }): string {
  if (!input.canSearch) return 'Search is available once the index is ready.';
  if (input.failed) return 'The search failed. Try again.';
  const typed = input.typed.trim();
  if (typed.length < MIN_QUERY_LENGTH) return input.results ? '' : 'Type at least two letters to search names, in any style: pauseQueue, pause_queue or pause queue.';
  if (input.searching) return 'Searching…';
  return input.results ? '' : 'No symbol matches. A name is matched whole: try a part of it, or separate words with spaces.';
}
