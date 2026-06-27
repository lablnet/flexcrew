import { useMemo } from 'react';
import { summarizeCash } from '@flexcrew/core/services/finance/analysis.js';
import { financeMonthlySummaryCsv } from '@flexcrew/core/services/finance/exports.js';
import type { FinanceWorkspaceInput } from '@flexcrew/core/types/finance.js';
import { downloadCsv } from '../lib/download.js';

const DUPLICATES_SHOWN = 20;

/** Monthly totals for the evidence panel: every observed month, the selected one, and exports. */
export function useFinanceMonthSummary(workspace: FinanceWorkspaceInput | null, month: string) {
  const records = workspace?.data.records;
  const months = useMemo(() => summarizeCash(records ?? []), [records]);
  const duplicates = workspace?.data.duplicateRows ?? [];
  const currency = workspace?.data.currency ?? 'USD';
  return {
    months,
    currency,
    selected: months.find((value) => value.month === month) ?? null,
    exportSummary: () => downloadCsv('finance-monthly-summary.csv', financeMonthlySummaryCsv(records ?? [], currency)),
    duplicateRowsLabel: duplicates.length
      ? `${duplicates.slice(0, DUPLICATES_SHOWN).join(', ')}${duplicates.length > DUPLICATES_SHOWN ? '…' : ''}`
      : '',
  };
}
