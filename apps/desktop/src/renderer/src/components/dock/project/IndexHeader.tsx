import { Database } from 'lucide-react';
import { Button } from '@lablnet/ui';
import type { CodeIndexStatus } from '@flexcrew/core/services/codeIndex/types.js';
import { dispatchAppCommand } from '../../../lib/appCommands.js';
import { progressPercent, type StateView, type Tone } from '../../../lib/codeIndexView.js';
import { SettingsSwitch } from '../../settings/ModelList.js';

const PILL: Record<Tone, string> = {
  good: 'bg-emerald-500/15 text-emerald-300', busy: 'bg-indigo-500/15 text-indigo-300', muted: 'bg-white/10 text-subtle',
  warn: 'bg-amber-500/15 text-amber-300', bad: 'bg-rose-500/15 text-rose-300',
};

/** The title row of the index card: what state it is in and why, progress while it runs, and the switch for this project. */
export function IndexHeader({ status, view, updated, toggleDisabled, onToggle }: {
  status: CodeIndexStatus; view: StateView; updated: string; toggleDisabled: boolean; onToggle: () => void;
}) {
  const percent = progressPercent(status);
  return (
    <header className="space-y-2">
      <div className="flex min-w-0 items-center gap-2">
        <Database size={16} className="shrink-0 text-brand-lighter" aria-hidden />
        <h3 className="m-0 min-w-0 flex-1 truncate text-sm font-semibold">Code index</h3>
        <span className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-xs ${PILL[view.tone]}`} role="status" data-state={status.state}>{view.label}</span>
        <SettingsSwitch label="Use indexing for this project" checked={!!status.projectEnabled} disabled={toggleDisabled} onChange={onToggle} />
      </div>
      <p title={status.root} className="m-0 min-w-0 truncate text-xs text-subtle">{status.root}</p>
      {view.detail && <p className={`m-0 text-xs ${view.tone === 'bad' ? 'text-rose-300' : 'text-subtle'}`} role={view.tone === 'bad' ? 'alert' : undefined}>{view.detail}</p>}
      {percent !== undefined && (
        <div role="progressbar" aria-label="Indexing progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-indigo-400 transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      )}
      {updated && status.state === 'ready' && <p className="m-0 text-xs text-subtle">{updated}</p>}
      {status.globalEnabled === false && <Button size="sm" variant="outline" onClick={() => dispatchAppCommand({ type: 'open-settings', section: 'code-index' })}>Open indexing settings</Button>}
    </header>
  );
}
