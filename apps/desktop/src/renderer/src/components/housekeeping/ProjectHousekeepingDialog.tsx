import { GitBranch, ShieldCheck, Trash2 } from 'lucide-react';
import { AppDialog, InlineError } from '@flexcrew/ui';
import { Button } from '@lablnet/ui';
import { useProjectHousekeeping } from '../../hooks/useProjectHousekeeping.js';

const REMOVE = 'grid size-6 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle transition hover:bg-red-500/20 hover:text-red-400';
const ROW = 'flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2 py-1.5';
const EMPTY = 'm-0 text-xs text-subtle';

/**
 * Housekeeping for the open chat's project: the approval rules the user saved ("Always allow"
 * answers), and the branches specialists left behind. Both are lists the user can prune.
 */
export function ProjectHousekeepingDialog({ open, onClose, sessionName }: { open: boolean; onClose: () => void; sessionName: string | undefined }) {
  const view = useProjectHousekeeping(open, sessionName);
  return (
    <AppDialog open={open} onOpenChange={next => { if (!next) onClose(); }} title="Approval rules and specialist branches" description="What you have told FlexCrew to stop asking about in this project, and the branches specialists left for you to merge or remove." icon={ShieldCheck} size="lg">
      <div aria-label="Project housekeeping" className="flex flex-col gap-5">
        {view.error && <InlineError message={view.error} />}

        <section aria-label="Saved approval rules">
          <h3 className="m-0 mb-1.5 text-xs font-semibold text-white">Saved approval rules</h3>
          {view.rules.length === 0 ? (
            <p className={EMPTY}>None. When you choose “Always allow” on an approval, the rule appears here.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {view.rules.map(rule => (
                <li key={rule.id} data-testid="saved-rule" className={ROW}>
                  <span className={`size-1.5 shrink-0 rounded-full ${rule.tone === 'deny' ? 'bg-red-400' : 'bg-emerald-400'}`} />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-white" title={rule.subject}>{rule.subject}</span>
                  <span className="shrink-0 whitespace-nowrap text-2xs text-subtle">{rule.effect}</span>
                  <button type="button" onClick={() => view.removeRule(rule.id)} aria-label={`Remove the rule for ${rule.subject}`} title="Remove this rule. FlexCrew asks again from then on." className={REMOVE}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Specialist branches">
          <h3 className="m-0 mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-white"><GitBranch className="h-3.5 w-3.5 text-subtle" />Specialist branches</h3>
          {view.branches.length === 0 ? (
            <p className={EMPTY}>None. A specialist that works in its own worktree leaves its work on a branch, listed here until you remove it.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {view.branches.map(branch => (
                <li key={branch.id} data-testid="specialist-branch" className={ROW}>
                  <div className="min-w-0 flex-1">
                    <p className="m-0 truncate font-mono text-xs text-white" title={branch.path}>{branch.branch}</p>
                    <p className="m-0 truncate text-2xs text-subtle">{branch.holds}</p>
                  </div>
                  <button type="button" onClick={() => view.removeBranch(branch.id)} aria-label={`Remove the branch ${branch.branch}`} title="Remove this worktree and its branch" className={REMOVE}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {view.pending && (
            <div role="alert" className="mt-2 rounded-lg border border-red-400/30 bg-red-500/10 p-3">
              <p className="m-0 text-xs font-medium text-white">Remove {view.pending.branch}? This work exists only there and will be lost:</p>
              <pre className="m-0 mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap break-words font-mono text-2xs text-white/80">{view.pending.lines.join('\n')}</pre>
              <div className="mt-2 flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={view.cancelRemoval}>Keep it</Button>
                <Button type="button" variant="primary" size="sm" onClick={view.confirmRemoval}>Remove and lose this work</Button>
              </div>
            </div>
          )}
        </section>
      </div>
    </AppDialog>
  );
}
