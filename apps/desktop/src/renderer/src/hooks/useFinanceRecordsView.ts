import { useEffect, useMemo, useState } from 'react';
import { expenseChanges, type CashImport } from '@flexcrew/core/services/finance/analysis.js';
import { financeRecordsCsv } from '@flexcrew/core/services/finance/exports.js';
import { downloadCsv } from '../lib/download.js';

const PAGE_SIZE = 100;

/**
 * Records-tab view model: the selected month's transactions, the month-over-month expense
 * comparison, and pagination that starts on the page holding the first agent-cited row.
 */
export function useFinanceRecordsView(data: CashImport, month: string, highlightedRows: number[]) {
  const records = useMemo(() => data.records.filter((record) => record.date.startsWith(month)), [data.records, month]);
  const changes = useMemo(() => expenseChanges(data.records, month), [data.records, month]);
  // A stable key for the cited rows: the prop is usually a fresh array on every render.
  const citedKey = highlightedRows.join(',');
  const highlighted = useMemo(() => new Set(highlightedRows), [citedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pageOfFirstEvidence = () => {
    const firstEvidenceIndex = records.findIndex((record) => highlighted.has(record.sourceRow));
    return Math.floor(Math.max(0, firstEvidenceIndex) / PAGE_SIZE) * PAGE_SIZE;
  };
  const [offset, setOffset] = useState(pageOfFirstEvidence);
  // When the agent cites different rows, jump to them. Done here, not by remounting the tab,
  // so a form or dialog the user has open is never thrown away.
  useEffect(() => {
    if (highlighted.size) setOffset(pageOfFirstEvidence());
    // Only a change in the cited rows should trigger a jump, not every edit to the records.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [citedKey]);
  // Clamp after edits shrink the month, so a deleted last row never leaves an empty page.
  const pageOffset = Math.min(offset, Math.max(0, Math.floor((records.length - 1) / PAGE_SIZE) * PAGE_SIZE));

  return {
    records,
    changes,
    pageRecords: records.slice(pageOffset, pageOffset + PAGE_SIZE),
    firstShown: records.length ? pageOffset + 1 : 0,
    lastShown: Math.min(records.length, pageOffset + PAGE_SIZE),
    hasPrevious: pageOffset > 0,
    hasNext: pageOffset + PAGE_SIZE < records.length,
    previousPage: () => setOffset(Math.max(0, pageOffset - PAGE_SIZE)),
    nextPage: () => setOffset(pageOffset + PAGE_SIZE),
    isHighlighted: (sourceRow: number) => highlighted.has(sourceRow),
    exportRecords: () => downloadCsv(`finance-records${month ? `-${month}` : ''}.csv`, financeRecordsCsv(records, data.currency)),
  };
}
