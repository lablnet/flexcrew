/**
 * Context window usage split by what uses the space. Pure: the numbers come from
 * `ContextState.tokenBreakdown`, this module turns them into the shape `/context` shows.
 */

export type ContextCategoryId = 'system' | 'tools' | 'skills' | 'files' | 'messages';

export interface ContextCategoryTokens {
  id: ContextCategoryId;
  tokens: number;
}

export interface ContextCategory extends ContextCategoryTokens {
  label: string;
  /** Share of the whole context window, 0-100. */
  percent: number;
}

export interface ContextBreakdown {
  used: number;
  total: number;
  remaining: number;
  /** Share of the window in use, 0-100. */
  percent: number;
  categories: ContextCategory[];
}

export const CONTEXT_CATEGORY_LABELS: Record<ContextCategoryId, string> = {
  system: 'System prompt',
  tools: 'Tools',
  skills: 'Skills',
  files: 'Attached files',
  messages: 'Messages',
};

const CATEGORY_ORDER: readonly ContextCategoryId[] = ['system', 'tools', 'skills', 'files', 'messages'];

const share = (tokens: number, total: number) => (total > 0 ? Math.min(100, (tokens / total) * 100) : 0);

export function buildContextBreakdown(parts: readonly ContextCategoryTokens[], contextWindow: number): ContextBreakdown {
  const total = Math.max(0, Math.floor(contextWindow));
  const categories = CATEGORY_ORDER.map(id => {
    const tokens = Math.max(0, Math.round(parts.find(part => part.id === id)?.tokens ?? 0));
    return { id, label: CONTEXT_CATEGORY_LABELS[id], tokens, percent: share(tokens, total) };
  });
  const used = categories.reduce((sum, category) => sum + category.tokens, 0);
  return { used, total, remaining: Math.max(0, total - used), percent: share(used, total), categories };
}

/** Accept only a well-formed breakdown (cards are rebuilt from message text, which is untrusted). */
export function parseContextBreakdown(value: unknown): ContextBreakdown | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { total?: unknown; categories?: unknown };
  if (typeof raw.total !== 'number' || !Number.isFinite(raw.total) || raw.total < 0 || !Array.isArray(raw.categories)) return null;
  const parts: ContextCategoryTokens[] = [];
  for (const entry of raw.categories as Array<{ id?: unknown; tokens?: unknown }>) {
    if (!entry || typeof entry !== 'object') return null;
    if (!CATEGORY_ORDER.includes(entry.id as ContextCategoryId)) return null;
    if (typeof entry.tokens !== 'number' || !Number.isFinite(entry.tokens) || entry.tokens < 0) return null;
    if (parts.some(part => part.id === entry.id)) return null;
    parts.push({ id: entry.id as ContextCategoryId, tokens: entry.tokens });
  }
  // Numbers are recomputed from the parts, so a card can never show totals that do not add up.
  return buildContextBreakdown(parts, raw.total);
}

const formatPercent = (value: number) => `${value.toFixed(1)}%`;

/** Plain-text table for the terminal UI and for hosts without cards. */
export function formatContextBreakdown(breakdown: ContextBreakdown): string {
  const width = Math.max(...breakdown.categories.map(category => category.label.length));
  const rows = breakdown.categories.map(
    category => `${category.label.padEnd(width)}  ${category.tokens.toLocaleString('en-US').padStart(9)}  ${formatPercent(category.percent).padStart(6)}`
  );
  return [
    ...rows,
    `${'Free'.padEnd(width)}  ${breakdown.remaining.toLocaleString('en-US').padStart(9)}  ${formatPercent(100 - breakdown.percent).padStart(6)}`,
  ].join('\n');
}
