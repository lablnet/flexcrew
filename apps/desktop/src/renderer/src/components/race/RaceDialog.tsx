import { Flag } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@lablnet/ui';
import type { RaceController } from '../../hooks/useRace.js';
import { candidateSummary, modelName } from '../../lib/race.js';

const button = 'inline-flex h-7 cursor-pointer items-center rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-white transition hover:bg-white/[0.08] disabled:cursor-default disabled:opacity-40';
const primary = `${button} !border-brand/40 !bg-brand/20`;

interface RaceDialogProps {
  open: boolean;
  race: RaceController;
  onClose: () => void;
}

/** Race models on one task, then compare the candidates and keep one. Markup only; state is in `useRace`. */
export function RaceDialog({ open, race, onClose }: RaceDialogProps) {
  if (!open) return null;
  const { report, options } = race;
  return (
    <Dialog open onOpenChange={next => !next && onClose()}>
      <DialogContent aria-label="Model race" className="!max-w-[min(94vw,860px)] w-[94vw] !p-0 overflow-hidden flex max-h-[80vh] flex-col gap-0 bg-surface-sidebar border-white/10 text-white shadow-2xl">
        <div className="flex shrink-0 items-center gap-2.5 border-b border-white/[0.08] px-4 py-3">
          <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300"><Flag size={16} /></div>
          <div className="min-w-0 flex-1">
            <DialogTitle className="m-0 text-sm font-semibold text-white">{report ? 'Race results' : 'Race models on a task'}</DialogTitle>
            <DialogDescription className="m-0 mt-0.5 truncate text-[11px] text-subtle">
              {report ? report.group.prompt : 'Each model works on the same task in its own chat and worktree. Compare them and keep one.'}
            </DialogDescription>
          </div>
          {report && <button type="button" onClick={() => void race.runTests()} disabled={race.busy} title="Run the project's tests in each finished candidate's worktree" className={button}>Run tests in each</button>}
          {report && <button type="button" onClick={race.newRace} disabled={race.busy} className={button}>New race</button>}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {race.error && <p role="alert" className="m-0 mb-3 text-xs text-amber-300">{race.error}</p>}

          {report ? (
            <ul aria-label="Candidates" className="m-0 grid list-none gap-3 p-0" style={{ gridTemplateColumns: `repeat(${Math.min(report.candidates.length, 4)}, minmax(0, 1fr))` }}>
              {report.candidates.map(candidate => {
                const summary = candidateSummary(candidate);
                return (
                  <li key={candidate.sessionName} className={`flex flex-col gap-1.5 rounded-xl border p-3 ${candidate.kept ? 'border-brand/50 bg-brand/10' : 'border-white/[0.08] bg-white/[0.02]'}`}>
                    <p className="m-0 truncate text-sm font-medium text-white" title={candidate.model}>{modelName(candidate.model)}</p>
                    <p className="m-0 text-xs text-subtle">{summary.state}{summary.time !== '—' ? ` · ${summary.time}` : ''}</p>
                    <p className="m-0 text-xs text-white">{summary.changes}</p>
                    <p className="m-0 text-2xs text-subtle">{summary.tests}</p>
                    <p className="m-0 text-2xs text-subtle">{summary.cost}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <button type="button" disabled={!candidate.exists} onClick={() => { race.openChat(candidate.sessionName); onClose(); }} title="Open this chat; its changes are in Changes" className={button}>Open</button>
                      {!report.group.kept && (
                        <button type="button" disabled={race.busy || !candidate.exists} onClick={() => void race.keep(candidate.sessionName)} title="Keep this chat and archive the others. Nothing is deleted." className={primary}>Keep this one</button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <form className="flex flex-col gap-3" onSubmit={event => { event.preventDefault(); void race.start(); }}>
              <fieldset className="m-0 border-0 p-0">
                <legend className="mb-1.5 p-0 text-xs font-medium text-white">Models (2 to {options?.maxModels ?? 4})</legend>
                <div className="flex flex-wrap gap-1.5">
                  {(options?.models ?? []).map(model => (
                    <label key={model.id} title={model.id} className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${race.selected.includes(model.id) ? 'border-brand/50 bg-brand/15 text-white' : 'border-white/[0.08] bg-white/[0.02] text-subtle'}`}>
                      <input type="checkbox" checked={race.selected.includes(model.id)} onChange={() => race.toggle(model.id)} />{model.label}
                    </label>
                  ))}
                  {options && options.models.length === 0 && <p className="m-0 text-xs text-subtle">No models are enabled in Settings.</p>}
                </div>
              </fieldset>
              <textarea aria-label="Task" value={race.prompt} onChange={event => race.setPrompt(event.target.value)} rows={5} placeholder="Describe the task every model should do"
                className="w-full resize-y rounded-lg border border-white/10 bg-surface-input px-2.5 py-2 text-xs text-white outline-none focus:border-brand/50" />
              {race.selected.length >= 2 && (
                <p className="m-0 text-xs text-amber-300">The task runs {race.selected.length} times, once per model, and is paid for {race.selected.length} times. Each run counts toward your spending limits.</p>
              )}
              <div className="flex items-center gap-2">
                <p className="m-0 min-w-0 flex-1 text-[11px] text-subtle">{race.startProblem ?? 'Each model gets its own worktree and branch.'}</p>
                <button type="submit" disabled={race.busy || race.startProblem !== null} className={primary}>{race.busy ? 'Starting…' : 'Start race'}</button>
              </div>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
