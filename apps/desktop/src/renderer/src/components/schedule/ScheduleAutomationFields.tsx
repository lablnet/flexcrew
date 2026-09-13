import type { ScheduleAutomationFormController } from '../../hooks/useScheduleAutomationForm.js';
import { TRIGGER_OPTIONS, type TriggerKind } from '../../lib/scheduleAutomation.js';

const field = 'mt-1.5 w-full rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs text-white outline-none focus:border-brand/50';
const check = 'flex cursor-pointer items-start gap-2 text-xs text-white';

/** "How it runs" options of a schedule: what starts it, its own worktree, a draft pull request, a time limit. Markup only. */
export function ScheduleAutomationFields({ automation }: { automation: ScheduleAutomationFormController }) {
  const { form, change } = automation;
  const trigger = TRIGGER_OPTIONS.find(option => option.value === form.trigger)!;
  return (
    <fieldset className="m-0 space-y-3 border-0 p-0">
      <legend className="p-0 text-xs font-medium text-muted-foreground">How it runs</legend>
      <div>
        <label htmlFor="schedule-trigger" className="text-xs text-muted-foreground">Start</label>
        <select id="schedule-trigger" value={form.trigger} onChange={event => change({ trigger: event.target.value as TriggerKind })} className={field}>
          {TRIGGER_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <p className="m-0 mt-1 text-2xs text-muted-foreground">{trigger.hint}</p>
        {form.trigger === 'failed-check' && (
          <input aria-label="Branch to watch" value={form.branch} onChange={event => change({ branch: event.target.value })} placeholder="Branch, for example main" maxLength={250} className={field} />
        )}
        {form.trigger === 'issue-label' && (
          <input aria-label="Issue label" value={form.label} onChange={event => change({ label: event.target.value })} placeholder="Label, for example bug" maxLength={50} className={field} />
        )}
      </div>
      <label className={check}>
        <input type="checkbox" checked={form.worktree} onChange={event => change({ worktree: event.target.checked })} className="mt-0.5" />
        <span>Run in its own worktree<span className="block text-2xs text-muted-foreground">Each run is a new Code chat on its own branch, so it never touches your working folder. Needs a Git repository.</span></span>
      </label>
      <label className={`${check} ${form.worktree ? '' : 'opacity-50'}`}>
        <input type="checkbox" checked={form.draftPullRequest} disabled={!form.worktree} onChange={event => change({ draftPullRequest: event.target.checked })} className="mt-0.5" />
        <span>Open a draft pull request when done<span className="block text-2xs text-muted-foreground">Always a draft, never merged. The next run waits until you merge or close it.</span></span>
      </label>
      <div>
        <label htmlFor="schedule-minutes" className="text-xs text-muted-foreground">Stop after (minutes)</label>
        <input id="schedule-minutes" type="number" min={1} max={240} value={form.maxMinutes} onChange={event => change({ maxMinutes: event.target.valueAsNumber })} className={field} />
        <p className="m-0 mt-1 text-2xs text-muted-foreground">Applies when the run uses its own worktree or starts from an event.</p>
      </div>
      <div>
        <label htmlFor="schedule-usd" className="text-xs text-muted-foreground">Spending limit (dollars, optional)</label>
        <input id="schedule-usd" type="number" min={0.01} max={100} step={0.01} value={form.maxUsd} placeholder="No limit" onChange={event => change({ maxUsd: event.target.value })} className={field} />
        <p className="m-0 mt-1 text-2xs text-muted-foreground">The run is stopped when its estimated cost reaches this. Nobody is there to press Resume.</p>
      </div>
      {automation.problem && <p role="alert" className="m-0 text-2xs text-amber-300">{automation.problem}</p>}
    </fieldset>
  );
}
