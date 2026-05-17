import { Database, Upload, X } from 'lucide-react';
import type { FinanceWorkspaceInput, FinanceWorkspaceSummary } from '@flexcrew/core/types/finance.js';
import { financeButton } from './styles.js';

interface FinanceWorkspaceRailProps {
  catalog: FinanceWorkspaceSummary[];
  workspace: FinanceWorkspaceInput | null;
  disabled: boolean;
  dirty: boolean;
  className: string;
  onSelect: (id: string) => void;
  onImport: () => void;
  onClose: () => void;
}

export function FinanceWorkspaceRail(props: FinanceWorkspaceRailProps) {
  return (
    <aside aria-label="Finance workspaces" className={props.className}>
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          <Database size={14} className="text-indigo-400" />
          <h2 className="m-0 text-xs font-semibold text-zinc-400 uppercase tracking-wider">Workspaces</h2>
        </div>
        <button type="button" onClick={props.onClose} aria-label="Close workspace list" title="Close workspace rail" className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/[0.08] transition"><X size={15} /></button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
        {props.dirty && !props.workspace?.id && (
          <div className="rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3 py-3 text-xs">
            <p className="m-0 font-medium text-indigo-200 break-words">{props.workspace?.name || 'New workspace'}</p>
            <p className="mt-1 mb-0 text-zinc-400">Unsaved draft</p>
          </div>
        )}
        {props.catalog.map((entry) => (
          <button
            key={entry.id}
            type="button"
            disabled={props.disabled || props.dirty}
            aria-current={entry.id === props.workspace?.id ? 'true' : undefined}
            onClick={() => props.onSelect(entry.id)}
            className={`w-full rounded-lg px-3 py-2.5 text-left transition disabled:opacity-50 ${entry.id === props.workspace?.id ? 'bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-500/30' : 'text-zinc-300 hover:bg-white/[0.04]'}`}
          >
            <span className="flex items-start gap-2"><Database size={13} className="mt-0.5 shrink-0 text-indigo-400" /><span className="min-w-0 break-words text-xs font-medium">{entry.name}</span></span>
            <span className="mt-1 block pl-5 text-[11px] text-zinc-500">{entry.currency} · {entry.recordCount} records{entry.id === props.workspace?.id && props.dirty ? ' · edited' : ''}</span>
          </button>
        ))}
        {!props.catalog.length && !props.dirty && (
          <div className="px-3 py-6 text-center">
            <Database size={20} className="mx-auto text-zinc-600 mb-2" />
            <p className="m-0 text-xs text-zinc-400 font-medium">No saved workspaces</p>
            <p className="mt-1 mb-0 text-[11px] leading-relaxed text-zinc-500">Your saved businesses and datasets will appear here.</p>
          </div>
        )}
      </div>
      <div className="p-3 border-t border-white/[0.06] space-y-3">
        <button type="button" className={`${financeButton} w-full`} disabled={props.disabled || props.dirty} onClick={props.onImport}><Upload size={14} />Import data</button>
        <p className="text-[11px] leading-relaxed text-zinc-500 m-0">Recent conversations stay in the app sidebar. Each workspace keeps its own saved data and plans.</p>
      </div>
    </aside>
  );
}
