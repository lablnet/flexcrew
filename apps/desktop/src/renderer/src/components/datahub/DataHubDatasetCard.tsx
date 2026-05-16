import { ExternalLink, FileSpreadsheet, Trash2 } from 'lucide-react';
import type { Dataset, ExportFormat } from '@flexcrew/core/types/datahub.js';
import type { DataHubSelection } from './DataHubInspector.js';
import type { DataHubDeleteTarget } from './DataHubDeleteDialog.js';

interface DatasetCardProps {
  dataset: Dataset;
  disabled: boolean;
  exporting: string | null;
  onSelect(selection: DataHubSelection): void;
  onDelete(target: DataHubDeleteTarget): void;
  onExport(id: string, format: ExportFormat): void;
}
/** Present a dataset's run summary and the actions available for its saved records. */
export function DataHubDatasetCard({
  dataset,
  disabled,
  exporting,
  onSelect,
  onDelete,
  onExport,
}: DatasetCardProps) {
  return (
    <div
      key={dataset.id}
      className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 hover:bg-white/[0.04] transition"
    >
      <div className="flex items-center justify-between mb-1.5">
        <button
          type="button"
          title={dataset.name}
          onClick={() => onSelect({ kind: 'dataset', id: dataset.id })}
          className="text-left text-xs font-semibold text-white bg-transparent border-0 cursor-pointer hover:text-indigo-300"
        >
          {dataset.name}
        </button>
        <button
          type="button"
          title="Delete dataset"
          aria-label={`Delete dataset ${dataset.name}`}
          disabled={disabled}
          onClick={() => onDelete({ kind: 'dataset', id: dataset.id, name: dataset.name })}
          className="ml-auto mr-2 p-1 text-red-400 hover:text-red-300 bg-transparent border-0 cursor-pointer disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4" />
        </button>
        <span className="text-[10px] text-[#8b8b9a] bg-white/[0.05] px-1.5 py-0.5 rounded">
          {Object.keys(dataset.schema || {}).length} fields
        </span>
      </div>
      <p className="text-[10px] text-[#a5a5b5] my-1">
        {dataset.latestRun
          ? `${dataset.latestRun.status} · ${dataset.latestRun.rowCount} rows`
          : 'No runs yet'}
      </p>
      {dataset.latestRun?.qualityReport && (
        <p
          className={`text-[10px] my-1 ${dataset.latestRun.qualityReport.status === 'passed' ? 'text-emerald-300' : 'text-amber-300'}`}
        >
          Quality {dataset.latestRun.qualityReport.status} ·{' '}
          {dataset.latestRun.qualityReport.totalIssues} issues · Open records for details
        </p>
      )}
      {dataset.latestRun && dataset.latestRun.status !== 'completed' && (
        <p className="text-[10px] text-[#a5a5b5]">
          Exports use the latest successful run. Previous runs remain in record history.
        </p>
      )}
      {dataset.sourceUrl && (
        <p className="text-[10px] text-[#8b8b9a] truncate mb-2 flex items-center gap-1">
          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
          {dataset.sourceUrl}
        </p>
      )}
      <div className="flex items-center gap-1.5 pt-1 border-t border-white/[0.04]">
        <button
          type="button"
          onClick={() => onSelect({ kind: 'dataset', id: dataset.id })}
          className="rounded bg-indigo-500/20 text-indigo-300 text-[10px] px-2 py-1 border-0 cursor-pointer"
        >
          Open records
        </button>
        <button
          type="button"
          disabled={exporting === dataset.id}
          onClick={() => onExport(dataset.id, 'xlsx')}
          className="flex items-center gap-1 rounded bg-white/[0.06] hover:bg-white/[0.1] text-[10px] font-medium text-indigo-300 px-2 py-1 transition border-0 cursor-pointer"
        >
          <FileSpreadsheet className="h-3 w-3" />
          Excel (XLSX)
        </button>
        <button
          type="button"
          disabled={exporting === dataset.id}
          onClick={() => onExport(dataset.id, 'csv')}
          className="rounded bg-white/[0.06] hover:bg-white/[0.1] text-[10px] font-medium text-[#d1d1d6] px-2 py-1 transition border-0 cursor-pointer"
        >
          CSV
        </button>
      </div>
    </div>
  );
}
