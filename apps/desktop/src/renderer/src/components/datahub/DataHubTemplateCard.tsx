import type { DataHubSchedule } from '@flexcrew/core/types/datahubSchedule.js';
import { Play, Trash2 } from 'lucide-react';
import type { ExtractionTemplate } from '@flexcrew/core/types/datahub.js';
import type { DataHubSelection } from './DataHubInspector.js';
import type { DataHubDeleteTarget } from './DataHubDeleteDialog.js';

interface TemplateCardProps {
  schedule?: DataHubSchedule;
  onSchedule?(template: ExtractionTemplate): void;
  template: ExtractionTemplate;
  disabled: boolean;
  covered?: boolean;
  running: string | null;
  onSelect(selection: DataHubSelection): void;
  onDelete(target: DataHubDeleteTarget): void;
  onRun(template: ExtractionTemplate): void;
}
/** Present one persisted workflow without coupling its actions to browser state management. */
export function DataHubTemplateCard({
  schedule,
  onSchedule,
  template,
  disabled,
  covered,
  running,
  onSelect,
  onDelete,
  onRun,
}: TemplateCardProps) {
  return (
    <div
      key={template.id}
      className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 hover:bg-white/[0.04] transition"
    >
      <div className="flex items-center justify-between mb-1">
        <button
          type="button"
          title={template.name}
          onClick={() => onSelect({ kind: 'template', id: template.id })}
          className="text-left text-xs font-semibold text-white bg-transparent border-0 cursor-pointer hover:text-indigo-300"
        >
          {template.name}
        </button>
        <button
          type="button"
          title="Delete template"
          aria-label={`Delete template ${template.name}`}
          disabled={disabled}
          onClick={() => onDelete({ kind: 'template', id: template.id, name: template.name })}
          className="ml-auto mr-2 p-1 text-red-400 hover:text-red-300 bg-transparent border-0 cursor-pointer disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4" />
        </button>
        <span className="text-[9px] bg-indigo-500/15 text-indigo-400 font-medium px-1.5 py-0.5 rounded">
          Zero-Token
        </span>
      </div>
      {onSchedule && (
        <button
          type="button"
          onClick={() => onSchedule(template)}
          className="my-2 text-xs text-indigo-300"
        >
          {schedule
            ? `Edit schedule · ${schedule.enabled ? schedule.frequency + ' at ' + schedule.time : 'Disabled'}`
            : 'Schedule runs'}
        </button>
      )}
      {schedule && (
        <p className="text-xs text-gray-400">
          {schedule.timezone} · {schedule.lastStatus} · {schedule.lastMessage}
        </p>
      )}
      <p className="text-[10px] text-[#8b8b9a] truncate mb-2">{template.sourceUrl}</p>
      <button
        type="button"
        onClick={() => onSelect({ kind: 'template', id: template.id })}
        className="text-[10px] text-indigo-300 bg-transparent border-0 cursor-pointer mb-2"
      >
        {template.pendingReviewCount
          ? `Review repairs (${template.pendingReviewCount})`
          : 'View template JSON / history'}
      </button>
      <button
        type="button"
        onClick={() => onSelect({ kind: 'template', id: template.id, panel: 'quality' })}
        className="block mb-2 text-[10px] text-indigo-300"
      >
        Quality checks{template.qualityRules?.enabled ? ' · Enabled' : ''}
      </button>
      <button
        type="button"
        disabled={disabled || covered}
        onClick={() => void onRun(template)}
        className="flex w-full items-center justify-center gap-1.5 rounded bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 text-xs font-medium py-1.5 transition border-0 cursor-pointer"
      >
        <Play className="h-3 w-3" />
        {running === template.id ? 'Running…' : 'Run template'}
      </button>
    </div>
  );
}
