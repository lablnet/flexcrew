import { useMemo, useState } from 'react';
import type { FinanceImportPreview, FinanceMapping } from '@flexcrew/core/types/finance.js';
import { mapFinanceImport, suggestFinanceMapping } from '@flexcrew/core/services/finance/mappedImport.js';
import { FINANCE_CURRENCIES, type CashImport } from '@flexcrew/core/services/finance/analysis.js';
import { financeButton, financeCard, financeInput } from './styles.js';

export function FinanceImportMapper({ preview, onImport, onCancel }: { preview: FinanceImportPreview; onImport: (data: CashImport, source: string) => void; onCancel: () => void }) {
  const [sheet, setSheet] = useState(0);
  const table = preview.tables[sheet];
  const [mapping, setMapping] = useState<FinanceMapping>(() => suggestFinanceMapping(table.headers));
  const validation = useMemo(() => {
    try { return { data: mapFinanceImport(table, mapping), error: '' }; }
    catch (failure) { return { data: null, error: (failure as Error).message }; }
  }, [table, mapping]);

  return <section className={financeCard} aria-label="Map financial import columns">
    <div className="flex justify-between items-center gap-3"><h2 className="m-0 text-lg font-semibold">Map your columns</h2><button className={financeButton} onClick={onCancel}>Cancel import</button></div>
    <p className="text-sm text-zinc-400">{preview.source} · first row is the header. Confirm how each column should be interpreted.</p>
    <label className="block text-sm space-y-2"><span>Sheet</span><select className={financeInput} value={sheet} onChange={(event) => { const next = Number(event.target.value); setSheet(next); setMapping(suggestFinanceMapping(preview.tables[next].headers)); }}>{preview.tables.map((value, index) => <option value={index} key={index}>{value.sheet}</option>)}</select></label>
    <div className="grid sm:grid-cols-3 gap-3">
      {(['date', 'description', 'category', 'amount', 'type', 'currency'] as const).map((field) => <label key={field} className="text-sm space-y-2 capitalize"><span className="block">{field}{field === 'date' || field === 'amount' ? ' *' : ''}</span><select className={financeInput} value={mapping[field]} onChange={(event) => setMapping({ ...mapping, [field]: Number(event.target.value) })}><option value={-1}>Not mapped</option>{table.headers.map((header, index) => <option key={index} value={index}>{index + 1}. {header || '(blank)'}</option>)}</select></label>)}
      <label className="text-sm space-y-2"><span className="block">Amount direction</span><select className={financeInput} value={mapping.direction} onChange={(event) => setMapping({ ...mapping, direction: event.target.value as FinanceMapping['direction'] })}><option value="signed">Positive = income, negative = expense</option><option value="type">Use type column; positive amounts</option></select></label>
      <label className="text-sm space-y-2"><span className="block">Date format</span><select className={financeInput} value={mapping.dateFormat} onChange={(event) => setMapping({ ...mapping, dateFormat: event.target.value as FinanceMapping['dateFormat'] })}><option value="iso">YYYY-MM-DD (ISO / Excel dates)</option><option value="day-first">DD/MM/YYYY</option><option value="month-first">MM/DD/YYYY</option></select></label>
      <label className="text-sm space-y-2"><span className="block">Default currency</span><select className={financeInput} value={mapping.defaultCurrency} onChange={(event) => setMapping({ ...mapping, defaultCurrency: event.target.value })}>{FINANCE_CURRENCIES.map((value) => <option key={value}>{value}</option>)}</select></label>
    </div>
    <p className="text-xs text-zinc-400">Use decimal points; comma thousands grouping is supported. Type values: income/credit/deposit/inflow or expense/debit/withdrawal/outflow. Empty categories become Uncategorized. Formula cells must be replaced with values.</p>
    <div className="overflow-auto max-h-48"><table className="w-full text-xs text-left"><thead><tr>{table.headers.map((value, index) => <th className="p-2" key={index}>{value}</th>)}</tr></thead><tbody>{table.rows.slice(0, 5).map((row, index) => <tr key={index}>{table.headers.map((_, column) => <td className="p-2 border-t border-white/5" key={column}>{row[column]}</td>)}</tr>)}</tbody></table></div>
    {validation.error ? <p role="status" className="text-amber-300 text-sm">{validation.error}</p> : <p role="status" className="text-indigo-300 text-sm">{validation.data?.records.length} valid transactions · {validation.data?.currency} · {validation.data?.duplicateRows.length} possible duplicates</p>}
    <button className={financeButton} disabled={!validation.data} onClick={() => validation.data && onImport(validation.data, `${preview.source} · ${table.sheet}`)}>Use mapped data</button>
  </section>;
}
