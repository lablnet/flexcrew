import { findingLocation, type FindingSeverity, type ReviewFindings } from '@flexcrew/core/services/review/findings.js';
import { useFindingsCard } from '../../hooks/useFindingsCard.js';

const severityClass: Record<FindingSeverity, string> = { high: 'text-red-400', medium: 'text-amber-300', low: 'text-subtle' };
const button = 'cursor-pointer rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-2xs text-white transition hover:bg-white/[0.1] disabled:cursor-default disabled:opacity-40';

/** `/code-review` result: findings grouped by file, each with "Fix this one" and Dismiss. */
export function ReviewFindingsCard({ review }: { review: ReviewFindings }) {
  const card = useFindingsCard(review);
  return (
    <section aria-label="Review findings" className="my-3 rounded-xl border border-white/[0.08] bg-surface-code p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 text-sm font-medium text-white">
          {review.findings.length === 0 ? 'No problems found' : `${review.findings.length} finding${review.findings.length === 1 ? '' : 's'}`}
          <span className="ml-2 text-xs font-normal text-subtle">in {review.target}</span>
        </h4>
        {review.findings.length > 0 && (
          <span className="flex gap-1.5">
            {card.isTestRun
              ? <button type="button" onClick={card.rerun} disabled={card.openCount === 0} title="Ask the assistant to run only the tests that failed" className={button}>Run failed again</button>
              : <button type="button" onClick={card.walkThrough} title="Open the changes to read each file" className={button}>Walk through</button>}
            <button type="button" onClick={card.fixAll} disabled={card.openCount === 0} title="Ask the assistant to fix every finding that is still open" className={button}>
              {card.openCount > 1 ? `Apply ${card.openCount} fixes` : 'Apply fix'}
            </button>
            <button type="button" onClick={card.dismissAll} disabled={card.openCount === 0} title="Dismiss every finding that is still open" className={button}>Dismiss all</button>
          </span>
        )}
      </header>
      {card.groups.map(group => (
        <div key={group.file} className="mt-3">
          <p className="m-0 mb-1 truncate font-mono text-2xs text-subtle" title={group.file}>{group.file}</p>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {group.findings.map(finding => {
              const state = card.stateOf(finding);
              return (
                <li key={finding.id} className={`rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 ${state === 'open' ? '' : 'opacity-50'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="m-0 min-w-0 text-xs leading-relaxed text-white">
                      <span className={`mr-1.5 text-2xs uppercase ${severityClass[finding.severity]}`}>{finding.severity}</span>
                      <span className="mr-1.5 font-mono text-2xs text-indigo-300">{findingLocation(finding)}</span>
                      {finding.summary}
                    </p>
                    {state === 'open' ? (
                      <span className="flex shrink-0 gap-1.5">
                        {!card.isTestRun && <button type="button" onClick={() => card.show(finding)} title="Open the changes on this file" className={button}>Show</button>}
                        <button type="button" onClick={() => card.fix(finding)} className={button}>Fix this one</button>
                        <button type="button" onClick={() => card.dismiss(finding)} className={button}>Dismiss</button>
                      </span>
                    ) : (
                      <span className="shrink-0 text-2xs text-subtle">{state === 'sent' ? 'Fix requested' : 'Dismissed'}</span>
                    )}
                  </div>
                  {finding.failureScenario && <p className="m-0 mt-1 text-2xs leading-relaxed text-subtle">When: {finding.failureScenario}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
