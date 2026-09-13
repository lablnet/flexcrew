import type { ContextBreakdown } from '@flexcrew/core/context/breakdown.js';
import { contextCardRows, contextCardSummary } from '../../lib/contextCard.js';

const toneClass = { ok: 'text-subtle', warn: 'text-amber-300', full: 'text-red-300' } as const;

/** `/context` as a card: one stacked bar for the window and a row per category. */
export function ContextUsageCard({ breakdown, usage }: { breakdown: ContextBreakdown; usage?: string }) {
  const rows = contextCardRows(breakdown);
  const summary = contextCardSummary(breakdown);
  return (
    <section aria-label="Context usage" className="my-3 rounded-xl border border-white/[0.08] bg-surface-code p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h4 className="m-0 text-sm font-medium text-white">Context window</h4>
        <span className={`text-xs ${toneClass[summary.tone]}`}>{summary.headline}</span>
      </header>
      <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]" role="img" aria-label={summary.headline}>
        {rows.filter(row => row.width > 0).map(row => (
          <span key={row.id} className={row.barClass} style={{ width: `${row.width}%` }} title={`${row.label}: ${row.percent}`} />
        ))}
      </div>
      <table className="mt-3 w-full border-collapse text-xs">
        <tbody>
          {rows.map(row => (
            <tr key={row.id}>
              <td className="py-1 pr-2 text-white"><span className={`mr-2 inline-block h-2 w-2 rounded-sm ${row.barClass}`} aria-hidden />{row.label}</td>
              <td className="py-1 pr-2 text-right font-mono text-subtle">{row.tokens}</td>
              <td className="w-16 py-1 text-right font-mono text-subtle">{row.percent}</td>
            </tr>
          ))}
          <tr className="border-t border-white/[0.06]">
            <td className="pt-2 text-subtle"><span className="mr-2 inline-block h-2 w-2 rounded-sm bg-white/[0.12]" aria-hidden />Free</td>
            <td className="pt-2 text-right font-mono text-subtle" colSpan={2}>{summary.free}</td>
          </tr>
        </tbody>
      </table>
      {usage && <p className="mb-0 mt-3 border-t border-white/[0.06] pt-2 text-xs text-subtle">Used by this chat so far: <span className="font-mono">{usage}</span> (estimate, not your provider's bill)</p>}
    </section>
  );
}
