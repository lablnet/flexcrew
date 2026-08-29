import type { CompanyDetailsState } from '../../hooks/useCompanyDetails.js';

/** One holding's company facts and recent earnings. Presentational. */
export function CompanyDetails({ state }: { state: CompanyDetailsState }) {
  if (state.loading) return <p className="m-0 text-zinc-500">Loading company details…</p>;
  if ('error' in state) return <p className="m-0 text-amber-300">{state.error}</p>;
  const { view } = state;
  return (
    <div className="space-y-2 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5" aria-label={`Company details for ${view.title}`}>
      <div>
        <p className="m-0 font-medium text-zinc-100">{view.title}</p>
        {view.subtitle && <p className="m-0 text-zinc-500">{view.subtitle}</p>}
      </div>
      {view.description && <p className="m-0 text-zinc-400">{view.description}</p>}
      {!!view.facts.length && (
        <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-1">
          {view.facts.map((fact) => <div key={fact.label} className="flex justify-between gap-2"><dt className="text-zinc-500">{fact.label}</dt><dd className="m-0 text-zinc-200">{fact.value}</dd></div>)}
        </dl>
      )}
      {!!view.earnings.length && (
        <table className="w-full text-left">
          <thead className="text-zinc-500"><tr>{['Quarter', 'Reported EPS', 'Expected', 'Surprise'].map((label) => <th key={label} className="p-1 font-normal">{label}</th>)}</tr></thead>
          <tbody>{view.earnings.map((row) => <tr key={row.date} className="border-t border-white/5"><td className="p-1">{row.date}</td><td className="p-1">{row.reported}</td><td className="p-1">{row.estimated}</td><td className="p-1">{row.surprise}</td></tr>)}</tbody>
        </table>
      )}
      {view.unavailable.map((line) => <p key={line} className="m-0 text-zinc-500">{line}</p>)}
      <p className="m-0 text-zinc-600">{view.source}</p>
    </div>
  );
}
