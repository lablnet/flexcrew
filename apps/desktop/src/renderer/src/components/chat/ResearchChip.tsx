import { Telescope, X } from 'lucide-react';
import { useResearch } from '../../contexts/ResearchContext.js';
import { RESEARCH_COPY } from '../../lib/research.js';

/** Shown beside the composer's + while Research is on; the cross turns it off. A failed change says why. */
export function ResearchChip() {
  const research = useResearch();
  if (!research.on) return research.error ? <span role="alert" className="text-micro text-amber-300">{research.error}</span> : null;
  return (
    <span title={RESEARCH_COPY.chipTitle} className="inline-flex items-center gap-1 rounded-lg bg-brand/15 py-1 pl-2 pr-1 text-micro font-semibold text-brand-lighter ring-1 ring-brand/30">
      <Telescope className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="whitespace-nowrap">{RESEARCH_COPY.chip}</span>
      <button type="button" onClick={research.toggle} disabled={research.busy} aria-label={RESEARCH_COPY.turnOff} title={RESEARCH_COPY.turnOff}
        className="flex cursor-pointer items-center rounded border-0 bg-transparent p-0.5 text-brand-lighter transition hover:bg-brand/20 disabled:cursor-default disabled:opacity-50">
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </span>
  );
}
