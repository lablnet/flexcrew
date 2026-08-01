import { useState } from 'react';
import type { DesignCompareCard as DesignCompare } from '@flexcrew/core/services/design/compareCard.js';
import { useDesignComparePictures } from '../../hooks/useDesignComparePictures.js';

const tab = 'cursor-pointer rounded-md border border-white/10 px-2 py-1 text-2xs text-white transition';

/**
 * Result of `compare_to_design`: the design and the running page side by side, or one over the
 * other with a slider, and the regions where they differ. Display only.
 */
export function DesignCompareCard({ card }: { card: DesignCompare }) {
  const pictures = useDesignComparePictures(card.id);
  const [view, setView] = useState<'side' | 'slider'>('side');
  const [split, setSplit] = useState(50);
  const ready = pictures !== 'loading' && pictures.design && pictures.build ? pictures : null;
  const percent = Math.round(card.differing * 1000) / 10;
  return (
    <section aria-label="Design check" className="my-3 rounded-xl border border-white/[0.08] bg-surface-code p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 text-sm font-medium text-white">
          {card.screen || 'Screen'} {percent === 0 ? 'matches the design' : `differs in ${percent}% of the picture`}
          <span className="ml-2 text-xs font-normal text-subtle">{card.width}×{card.height}</span>
        </h4>
        <span className="flex gap-1.5" role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'side'} onClick={() => setView('side')} className={`${tab} ${view === 'side' ? 'bg-white/[0.12]' : 'bg-white/[0.04]'}`}>Side by side</button>
          <button type="button" aria-pressed={view === 'slider'} onClick={() => setView('slider')} className={`${tab} ${view === 'slider' ? 'bg-white/[0.12]' : 'bg-white/[0.04]'}`}>Slider</button>
        </span>
      </header>
      {card.url && <p className="m-0 mt-1 truncate font-mono text-2xs text-subtle" title={card.url}>{card.url}</p>}
      {pictures === 'loading' && <p className="m-0 mt-3 text-xs text-subtle">Loading pictures…</p>}
      {pictures !== 'loading' && !ready && <p className="m-0 mt-3 text-xs text-subtle">The pictures of this check are no longer stored.</p>}
      {ready && view === 'side' && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <figure className="m-0"><img src={ready.design!} alt="Design" className="w-full rounded border border-white/10" /><figcaption className="mt-1 text-2xs text-subtle">Design</figcaption></figure>
          <figure className="m-0"><img src={ready.build!} alt="Build" className="w-full rounded border border-white/10" /><figcaption className="mt-1 text-2xs text-subtle">Build</figcaption></figure>
        </div>
      )}
      {ready && view === 'slider' && (
        <div className="mt-3">
          <div className="relative overflow-hidden rounded border border-white/10">
            <img src={ready.design!} alt="Design" className="block w-full" />
            <img src={ready.build!} alt="Build" className="absolute inset-0 block w-full" style={{ clipPath: `inset(0 0 0 ${split}%)` }} />
            {card.regions.map((region, index) => (
              <span key={index} aria-hidden="true" className="pointer-events-none absolute border border-amber-300/80"
                style={{ left: `${(region.x / card.width) * 100}%`, top: `${(region.y / card.height) * 100}%`, width: `${(region.width / card.width) * 100}%`, height: `${(region.height / card.height) * 100}%` }} />
            ))}
          </div>
          <input type="range" min={0} max={100} value={split} aria-label="Slider between design and build" onChange={event => setSplit(Number(event.target.value))} className="mt-2 w-full" />
          <p className="m-0 text-2xs text-subtle">Left of the handle: design. Right: build. Boxes mark where they differ.</p>
        </div>
      )}
      {card.regions.length > 0 && (
        <ul aria-label="Differences" className="m-0 mt-3 flex list-none flex-col gap-1 p-0">
          {card.regions.map((region, index) => (
            <li key={index} className="flex items-center gap-2 text-2xs text-subtle">
              <span className="font-mono text-white">{region.width}×{region.height} at ({region.x}, {region.y})</span>
              <span className="inline-block size-3 rounded-sm border border-white/20" style={{ background: region.designColor }} title={`Design ${region.designColor}`} />→
              <span className="inline-block size-3 rounded-sm border border-white/20" style={{ background: region.buildColor }} title={`Build ${region.buildColor}`} />
              <span>{region.designColor} → {region.buildColor}</span>
            </li>
          ))}
          {card.moreRegions > 0 && <li className="text-2xs text-subtle">… and {card.moreRegions} smaller</li>}
        </ul>
      )}
      <p className="m-0 mt-2 text-2xs text-subtle">A measurement, not a verdict: fonts and live data add small differences.</p>
    </section>
  );
}
