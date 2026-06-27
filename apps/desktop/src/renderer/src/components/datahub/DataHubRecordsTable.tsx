import { useState, useMemo } from 'react';
import { getRecordColumns } from '@flexcrew/core/services/datahub/recordColumns.js';
import {
  filterAndSortRecords,
  type SortCriteria,
} from '@flexcrew/core/services/datahub/recordFiltering.js';

interface RecordsTableProps {
  rows: Array<Record<string, unknown>>;
  compact?: boolean;
  searchable?: boolean;
  onServerSearch?: (query: string) => void;
  totalCount?: number;
}

/** Format values consistently in both the live preview and persisted dataset views. */
export function formatDataHubValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** Display every observed column, including fields absent from the first record, with instant search & filter controls. */
export function DataHubRecordsTable({
  rows,
  compact = false,
  searchable = true,
  onServerSearch,
  totalCount,
}: RecordsTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedColumn, setSelectedColumn] = useState('');
  const [sort, setSort] = useState<SortCriteria | null>(null);

  const columns = useMemo(() => getRecordColumns(rows), [rows]);

  const filteredRows = useMemo(() => {
    return filterAndSortRecords(
      rows,
      { column: selectedColumn, query: searchQuery },
      sort
    );
  }, [rows, selectedColumn, searchQuery, sort]);

  const toggleSort = (col: string) => {
    if (sort?.column === col) {
      if (sort.direction === 'asc') {
        setSort({ column: col, direction: 'desc' });
      } else {
        setSort(null);
      }
    } else {
      setSort({ column: col, direction: 'asc' });
    }
  };

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedColumn('');
    setSort(null);
    onServerSearch?.('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      onServerSearch?.(searchQuery);
    }
  };

  const cellClass = compact
    ? 'p-2 border-b border-white/5 max-w-48 truncate'
    : 'p-2 border border-white/10 align-top min-w-[140px] max-w-[500px] break-words';

  const showToolbar = searchable && !compact && rows.length > 0;

  return (
    <div className="flex flex-col h-full w-full">
      {showToolbar && (
        <div className="flex flex-wrap items-center gap-2 pb-3 pt-1 text-xs shrink-0">
          <div className="flex items-center gap-2 flex-1 min-w-[240px]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Filter records (e.g. 'keyword', '> 100', '= active')…"
              className="bg-surface-panel border border-white/10 rounded px-3 py-1.5 text-white placeholder:text-subtle-dim text-xs flex-1 focus:outline-none focus:border-blue-500/50"
            />
            <select
              value={selectedColumn}
              onChange={(e) => setSelectedColumn(e.target.value)}
              className="bg-surface-panel border border-white/10 rounded px-2.5 py-1.5 text-white text-xs"
            >
              <option value="">All Columns</option>
              {columns.map((col) => (
                <option key={col} value={col}>
                  {col}
                </option>
              ))}
            </select>
            {onServerSearch && (
              <button
                type="button"
                onClick={() => onServerSearch(searchQuery)}
                className="bg-blue-600/30 text-blue-200 hover:bg-blue-600/40 border border-blue-500/30 rounded px-2.5 py-1.5 transition text-xs"
              >
                Search Store
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-subtle-muted text-micro shrink-0">
            <span>
              Showing {filteredRows.length} of {totalCount ?? rows.length} rows
            </span>
            {(searchQuery || selectedColumn || sort) && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-blue-400 hover:text-blue-300 underline"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {filteredRows.length === 0 && rows.length > 0 ? (
        <div className="p-6 text-center text-xs text-subtle-muted bg-surface-elevated rounded border border-white/5 my-2">
          <p>No records matching filter &ldquo;{searchQuery}&rdquo;</p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-2 text-xs text-blue-400 hover:text-blue-300 underline"
          >
            Clear filter
          </button>
        </div>
      ) : (
        <div className="flex-1 overflow-auto">
          <table className="border-collapse text-xs w-full">
            <thead className="sticky top-0 bg-surface-panel z-10">
              <tr>
                {columns.map((column) => {
                  const isSorted = sort?.column === column;
                  return (
                    <th
                      key={column}
                      onClick={() => !compact && toggleSort(column)}
                      className={`text-left p-2 border-b border-white/10 select-none ${
                        !compact ? 'cursor-pointer hover:bg-white/5' : ''
                      }`}
                      title={!compact ? 'Click to sort' : undefined}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>{column}</span>
                        {isSorted && (
                          <span className="text-blue-400 text-2xs">
                            {sort.direction === 'asc' ? '▲' : '▼'}
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, index) => (
                <tr key={index} className="hover:bg-white/[0.02]">
                  {columns.map((column) => (
                    <td key={column} className={cellClass}>
                      {formatDataHubValue(row[column])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
