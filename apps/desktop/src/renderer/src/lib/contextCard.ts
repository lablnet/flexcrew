/** View rules for the context usage card. Numbers come from core; this only shapes them for display. */
import type { ContextBreakdown, ContextCategoryId } from '@flexcrew/core/context/breakdown.js';

/** Bar colour per category, as theme classes (never hard-coded colours). */
export const CONTEXT_CATEGORY_CLASS: Record<ContextCategoryId, string> = {
  system: 'bg-indigo-400',
  tools: 'bg-sky-400',
  skills: 'bg-purple-400',
  files: 'bg-amber-400',
  messages: 'bg-emerald-400',
};

export interface ContextCardRow {
  id: ContextCategoryId;
  label: string;
  tokens: string;
  percent: string;
  /** Width of the bar segment, in percent of the window. */
  width: number;
  barClass: string;
}

const formatTokens = (value: number) => value.toLocaleString('en-US');
const formatPercent = (value: number) => (value > 0 && value < 0.1 ? '<0.1%' : `${value.toFixed(1)}%`);

export function contextCardRows(breakdown: ContextBreakdown): ContextCardRow[] {
  return breakdown.categories.map(category => ({
    id: category.id,
    label: category.label,
    tokens: formatTokens(category.tokens),
    percent: formatPercent(category.percent),
    width: category.percent,
    barClass: CONTEXT_CATEGORY_CLASS[category.id],
  }));
}

export function contextCardSummary(breakdown: ContextBreakdown): { headline: string; free: string; tone: 'ok' | 'warn' | 'full' } {
  return {
    headline: `${formatTokens(breakdown.used)} of ${formatTokens(breakdown.total)} tokens used (${formatPercent(breakdown.percent)})`,
    free: `${formatTokens(breakdown.remaining)} free`,
    // Matches the point where the agent compacts the conversation (85%).
    tone: breakdown.percent >= 95 ? 'full' : breakdown.percent >= 85 ? 'warn' : 'ok',
  };
}
