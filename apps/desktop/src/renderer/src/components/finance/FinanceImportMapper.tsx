import type { FinanceImportPreview, FinanceMapping } from '@flexcrew/core/types/finance.js';
import { FINANCE_CURRENCIES, type CashImport } from '@flexcrew/core/services/finance/analysis.js';
import { useFinanceImportMapping } from '../../hooks/useFinanceImportMapping.js';
import { financeButton, financeCard, financeInput } from './styles.js';

const FIELDS = ['date', 'description', 'category', 'amount', 'type', 'currency'] as const;

/** Column mapping for a transaction import. Presentational; state and conversion live in `useFinanceImportMapping`. */
export function FinanceImportMapper({ preview, onImport, onCancel }: { preview: FinanceImportPreview; onImport: (data: CashImport, source: string) => void; onCancel: () => void }) {
  const flow = useFinanceImportMapping(preview, onImport);
  const { table, mapping } = flow;

  return <section className={financeCard} aria-label="Map financial import columns">
    <div className="flex justify-between items-center gap-3"><h2 className="m-0 text-lg font-semibold">Map your columns</h2><button className={financeButton} onClick={onCancel}>Cancel import</button></div>
    <p className="text-sm text-zinc-400">{preview.source} · first row is the header. Confirm how each column should be interpreted.</p>
    <label className="block text-sm space-y-2"><span>Sheet</span><select className={financeInput} disabled={flow.converting} value={flow.sheet} onChange={(event) => flow.setSheet(Number(event.target.value))}>{preview.tables.map((value, index) => <option value={index} key={index}>{value.sheet}</option>)}</select></label>
    <div className="grid sm:grid-cols-3 gap-3">
      {FIELDS.map((field) => <label key={field} className="text-sm space-y-2 capitalize"><span className="block">{field}{field === 'date' || field === 'amount' ? ' *' : ''}</span><select className={financeInput} disabled={flow.converting} value={mapping[field]} onChange={(event) => flow.setField(field, Number(event.target.value))}><option value={-1}>Not mapped</option>{table.headers.map((header, index) => <option key={index} value={index}>{index + 1}. {header || '(blank)'}</option>)}</select></label>)}
      <label className="text-sm space-y-2"><span className="block">Amount direction</span><select className={financeInput} disabled={flow.converting} value={mapping.direction} onChange={(event) => flow.setField('direction', event.target.value as FinanceMapping['direction'])}><option value="signed">Positive = income, negative = expense</option><option value="type">Use type column; positive amounts</option></select></label>
      <label className="text-sm space-y-2"><span className="block">Date format</span><select className={financeInput} disabled={flow.converting} value={mapping.dateFormat} onChange={(event) => flow.setField('dateFormat', event.target.value as FinanceMapping['dateFormat'])}><option value="iso">YYYY-MM-DD (ISO / Excel dates)</option><option value="day-first">DD/MM/YYYY</option><option value="month-first">MM/DD/YYYY</option></select></label>
      <label className="text-sm space-y-2"><span className="block">Default currency</span><select className={financeInput} disabled={flow.converting} value={mapping.defaultCurrency} onChange={(event) => flow.setField('defaultCurrency', event.target.value)}>{FINANCE_CURRENCIES.map((value) => <option key={value}>{value}</option>)}</select></label>
    </div>
    <p className="text-xs text-zinc-400">Use decimal points; comma thousands grouping is supported. Type values: income/credit/deposit/inflow or expense/debit/withdrawal/outflow. Empty categories become Uncategorized. Formula cells must be replaced with values.</p>
    <div className="overflow-auto max-h-48"><table className="w-full text-xs text-left"><thead><tr>{table.headers.map((value, index) => <th className="p-2" key={index}>{value}</th>)}</tr></thead><tbody>{table.rows.slice(0, 5).map((row, index) => <tr key={index}>{table.headers.map((_, column) => <td className="p-2 border-t border-white/5" key={column}>{row[column]}</td>)}</tr>)}</tbody></table></div>
    {flow.validationError ? <p role="status" className="text-amber-300 text-sm">{flow.validationError}</p> : <p role="status" className="text-indigo-300 text-sm">{flow.counts}</p>}
    {flow.mixed && (
      <div className="rounded-lg border border-indigo-500/20 bg-indigo-500/5 p-3 space-y-2 text-sm">
        <label className="block space-y-1"><span className="text-zinc-300">Workspace currency</span>
          <select className={financeInput} disabled={flow.converting} value={flow.workspaceCurrency} onChange={(event) => flow.setWorkspaceCurrency(event.target.value)}>{flow.currencies.map((value) => <option key={value}>{value}</option>)}</select>
        </label>
        <p className="m-0 text-xs text-zinc-400">{flow.convertNote} This needs market data turned on in Settings.</p>
      </div>
    )}
    {flow.error && <div role="alert" className="text-sm text-amber-300 space-y-2"><p className="m-0">{flow.error}</p>{flow.errorNeedsSettings && <button type="button" className={financeButton} onClick={flow.openMarketSettings}>Open market data settings</button>}</div>}
    <button className={financeButton} disabled={!flow.canUse} onClick={() => void flow.useMapped()}>{flow.converting ? 'Converting currencies…' : flow.mixed ? 'Convert and use mapped data' : 'Use mapped data'}</button>
  </section>;
}
