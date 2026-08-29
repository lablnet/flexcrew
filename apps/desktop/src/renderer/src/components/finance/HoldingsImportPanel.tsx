import { FileUp } from 'lucide-react';
import { FINANCE_CURRENCIES } from '@flexcrew/core/services/finance/analysis.js';
import { HOLDINGS_IMPORT_FIELDS, useHoldingsImport } from '../../hooks/useHoldingsImport.js';
import type { FinanceDraftEdits } from '../../hooks/useFinanceWorkspace.js';
import { financeButton, financeInput, financePrimaryButton } from './styles.js';

interface HoldingsImportPanelProps {
  disabled?: boolean;
  edits?: Pick<FinanceDraftEdits, 'importHoldings'>;
}

/** Import positions from a brokerage statement. Presentational; the flow lives in `useHoldingsImport`. */
export function HoldingsImportPanel({ disabled, edits }: HoldingsImportPanelProps) {
  const flow = useHoldingsImport(edits);

  return (
    <div className="space-y-3">
      {!flow.open && (
        <button type="button" className={financeButton} disabled={disabled || flow.busy || !edits} onClick={() => void flow.choose()}>
          <FileUp size={13} />{flow.busy ? 'Reading file…' : 'Import statement…'}
        </button>
      )}
      {flow.notice && <p role="status" className="m-0 text-xs text-emerald-300">{flow.notice}</p>}
      {flow.open && flow.mapping && (
        <section aria-label="Map statement columns" className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 space-y-3 text-xs">
          <p className="m-0 font-semibold text-indigo-300 uppercase tracking-wider">Positions from {flow.source}</p>
          <p className="m-0 text-zinc-400">Choose which columns hold each detail. The first row is the header. Rows for the same symbol (lots) are added together.</p>
          {flow.sheets.length > 1 && (
            <label className="block space-y-1"><span className="text-zinc-400">Sheet</span>
              <select className={financeInput} value={flow.sheet} onChange={(event) => flow.setSheet(Number(event.target.value))}>{flow.sheets.map((name, index) => <option key={index} value={index}>{name}</option>)}</select>
            </label>
          )}
          <div className="grid grid-cols-2 gap-2">
            {HOLDINGS_IMPORT_FIELDS.map((field) => (
              <label key={field.key} className="space-y-1"><span className="text-zinc-400">{field.label}{field.required ? ' *' : ''}</span>
                <select className={financeInput} value={flow.mapping![field.key]} onChange={(event) => flow.setColumn(field.key, Number(event.target.value))}>
                  <option value={-1}>Not in the file</option>
                  {flow.headers.map((header, index) => <option key={index} value={index}>{index + 1}. {header || '(blank)'}</option>)}
                </select>
              </label>
            ))}
            <label className="space-y-1"><span className="text-zinc-400">Currency for rows without one</span>
              <select className={financeInput} value={flow.mapping.defaultCurrency} onChange={(event) => flow.setDefaultCurrency(event.target.value)}>
                <option value="">Choose…</option>
                {FINANCE_CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
              </select>
            </label>
          </div>
          <fieldset className="m-0 space-y-1 border-0 p-0">
            <legend className="text-zinc-400">What to do with your current holdings</legend>
            <label className="flex items-center gap-2"><input type="radio" name="holdings-import-mode" checked={flow.mode === 'update'} onChange={() => flow.setMode('update')} />Set matching symbols to the statement's quantity, add new ones, keep the rest</label>
            <label className="flex items-center gap-2"><input type="radio" name="holdings-import-mode" checked={flow.mode === 'replace'} onChange={() => flow.setMode('replace')} />Replace all holdings with this statement</label>
          </fieldset>
          <div className="overflow-auto max-h-32">
            <table className="w-full text-left"><thead><tr>{flow.headers.map((header, index) => <th key={index} className="p-1.5 font-normal text-zinc-500">{header}</th>)}</tr></thead>
              <tbody>{flow.sampleRows.map((row, index) => <tr key={index} className="border-t border-white/5">{flow.headers.map((_, column) => <td key={column} className="p-1.5">{row[column]}</td>)}</tr>)}</tbody></table>
          </div>
          {flow.error ? <p role="status" className="m-0 text-amber-300">{flow.error}</p> : <p role="status" className="m-0 text-indigo-300">{flow.summary}</p>}
          {flow.skipped.map((line) => <p key={line} className="m-0 text-zinc-500">{line}</p>)}
          <div className="flex justify-end gap-2">
            <button type="button" className={financeButton} onClick={flow.cancel}>Cancel</button>
            <button type="button" className={financePrimaryButton} disabled={disabled || !flow.canApply} onClick={flow.apply}>Add to draft</button>
          </div>
        </section>
      )}
      {!flow.open && flow.error && <p role="alert" className="m-0 text-xs text-rose-300">{flow.error}</p>}
    </div>
  );
}
