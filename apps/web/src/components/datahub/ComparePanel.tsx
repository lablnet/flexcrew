import { useMemo, useState } from 'react';
import { compareDatasets, sharedColumns } from '../../lib/datasetCompare.js';
import type { DatasetRecord } from '../../lib/types.js';

const select = 'rounded-lg border border-white/10 bg-surface-input px-2 py-1.5 text-xs text-white outline-none';

/** Compares the open dataset (the newer one) with another by a key column. */
export function ComparePanel({ active, others }: { active: DatasetRecord; others: readonly DatasetRecord[] }) {
  const [otherId, setOtherId] = useState('');
  const [key, setKey] = useState('');
  const other = others.find((d) => d.id === otherId);
  const keys = other ? sharedColumns(active.columns, other.columns) : [];
  const useKey = keys.includes(key) ? key : (keys[0] ?? '');
  const diff = useMemo(() => (other && useKey ? compareDatasets(other, active, useKey) : null), [other, active, useKey]);

  if (!others.length) return null;
  return (
    <details className="mb-3 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs text-subtle-light">
      <summary className="cursor-pointer text-white">Compare with an older dataset</summary>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select aria-label="Older dataset" value={otherId} onChange={(e) => setOtherId(e.target.value)} className={select}>
          <option value="">Choose a dataset…</option>
          {others.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        {other && (keys.length ? (
          <label className="flex items-center gap-1.5">Match rows by
            <select aria-label="Key column" value={useKey} onChange={(e) => setKey(e.target.value)} className={select}>
              {keys.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        ) : <span className="text-amber-300">These datasets share no column to match rows by.</span>)}
      </div>
      {diff && (
        <div className="mt-3 space-y-2" aria-label="Comparison result">
          <p className="m-0 text-white">{diff.added.length} added · {diff.removed.length} removed · {diff.changed.length} changed · {diff.unchanged} unchanged{diff.skipped ? ` · ${diff.skipped} skipped (empty or repeated key)` : ''}</p>
          {diff.changed.slice(0, 20).map((c) => (
            <p key={c.key} className="m-0"><span className="font-mono text-white">{c.key}</span>: {c.fields.map((f) => `${f.column} ${f.before || '∅'} → ${f.after || '∅'}`).join(', ')}</p>
          ))}
          {diff.added.slice(0, 10).map((r, i) => <p key={`a${i}`} className="m-0 text-emerald-300">+ {r[useKey]}</p>)}
          {diff.removed.slice(0, 10).map((r, i) => <p key={`r${i}`} className="m-0 text-red-300">− {r[useKey]}</p>)}
        </div>
      )}
    </details>
  );
}
