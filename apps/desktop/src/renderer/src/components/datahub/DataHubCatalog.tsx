import type { DataHubSchedule } from '@flexcrew/core/types/datahubSchedule.js';
import { useState } from 'react';
import { RefreshCw, Layers, Code } from 'lucide-react';
import type { Dataset, ExtractionTemplate, ExportFormat } from '@flexcrew/core/types/datahub.js';
import type { DataHubSelection } from './DataHubInspector.js';
import type { DataHubDeleteTarget } from './DataHubDeleteDialog.js';
import { DataHubDatasetCard } from './DataHubDatasetCard.js';
import { DataHubTemplateCard } from './DataHubTemplateCard.js';

interface CatalogProps {
  schedules?: DataHubSchedule[];
  onSchedule?(template: ExtractionTemplate): void;
  datasets: Dataset[];
  templates: ExtractionTemplate[];
  loading: boolean;
  catalogError: string | null;
  processing: boolean;
  running: string | null;
  browserCovered?: boolean;
  exporting: string | null;
  reload(): Promise<void>;
  onSelect(selection: DataHubSelection): void;
  onDelete(target: DataHubDeleteTarget): void;
  onExport(id: string, format: ExportFormat): void;
  onRun(template: ExtractionTemplate): void;
}
/** Render catalog tabs and cards; persistence and execution are supplied as actions. */
export function DataHubCatalog({
  schedules,
  onSchedule,
  datasets,
  templates,
  loading,
  catalogError,
  processing,
  running,
  browserCovered,
  exporting,
  reload,
  onSelect,
  onDelete,
  onExport,
  onRun,
}: CatalogProps) {
  const [activeTab, setActiveTab] = useState<'datasets' | 'templates'>('datasets');
  return (
    <>
      <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('datasets')}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg transition cursor-pointer border-0 ${
              activeTab === 'datasets'
                ? 'bg-emerald-500/20 text-emerald-400'
                : 'text-[#8b8b9a] hover:text-white bg-transparent'
            }`}
          >
            Datasets ({datasets.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('templates')}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg transition cursor-pointer border-0 ${
              activeTab === 'templates'
                ? 'bg-emerald-500/20 text-emerald-400'
                : 'text-[#8b8b9a] hover:text-white bg-transparent'
            }`}
          >
            Templates ({templates.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => void reload()}
          title="Refresh Catalog"
          className="p-1 rounded-md text-[#8b8b9a] hover:text-white hover:bg-white/[0.05] transition cursor-pointer border-0 bg-transparent"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
        </button>
      </div>

      {catalogError && (
        <p role="alert" className="px-4 py-2 text-xs text-red-400">
          DataHub storage error: {catalogError}
        </p>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
        {activeTab === 'datasets' ? (
          datasets.length === 0 ? (
            <div className="text-center py-10 px-4 text-xs text-[#8b8b9a]">
              <Layers className="h-8 w-8 mx-auto mb-2 text-[#4a4a55] opacity-50" />
              <p className="font-medium text-white mb-1">No datasets yet</p>
              <p className="text-[11px] leading-relaxed">
                Start an extraction prompt in chat to populate structured datasets.
              </p>
            </div>
          ) : (
            datasets.map((d) => (
              <DataHubDatasetCard
                key={d.id}
                dataset={d}
                disabled={processing || !!running}
                exporting={exporting}
                onSelect={onSelect}
                onDelete={onDelete}
                onExport={onExport}
              />
            ))
          )
        ) : templates.length === 0 ? (
          <div className="text-center py-10 px-4 text-xs text-[#8b8b9a]">
            <Code className="h-8 w-8 mx-auto mb-2 text-[#4a4a55] opacity-50" />
            <p className="font-medium text-white mb-1">No templates yet</p>
            <p className="text-[11px] leading-relaxed">
              Ask the agent to validate and save a template for reusable runs.
            </p>
          </div>
        ) : (
          templates.map((t) => (
            <DataHubTemplateCard
              key={t.id}
              template={t}
              schedule={schedules?.find((s) => s.templateId === t.id)}
              onSchedule={onSchedule}
              disabled={processing || !!running}
              covered={browserCovered}
              running={running}
              onSelect={onSelect}
              onDelete={onDelete}
              onRun={onRun}
            />
          ))
        )}
      </div>
    </>
  );
}
