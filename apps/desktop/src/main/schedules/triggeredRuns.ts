/**
 * Desktop side of triggered runs. The rules are in core `services/schedule/automation.ts`; this
 * applies them around a scheduled run (own worktree, fixed prompt rules, time cap, draft pull
 * request) and watches the triggers that are not times. Dependencies are injected so it is
 * tested without Electron.
 */
import {
  AutomationStore, decideTrigger, issueOfEvent, normalizeAutomation, observeTrigger, openDraftPullRequest, pullRequestIsOpen,
  triggerPayloadText, triggeredRunPrompt, type ScheduleAutomation,
} from '@flexcrew/core/services/schedule/automation.js';
import type { PullRequestDeps } from '@flexcrew/core/services/git/pullRequestService.js';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';

export interface TriggeredRunDeps {
  store: AutomationStore;
  git: PullRequestDeps;
  /** Give the open (fresh) Code chat its own worktree; returns its branch. */
  enableWorktree(): Promise<string | null>;
  /** The chat's own spending cap, and what it has used (estimated dollars). */
  spend?: { setCap(sessionName: string, usd: number | null): void; usd(sessionName: string): number };
  /** Injected so the check is tested without waiting. */
  every?(action: () => void, ms: number): () => void;
}

export function createTriggeredRuns(deps: TriggeredRunDeps) {
  let polling = false;

  return {
    get: (taskId: string): ScheduleAutomation | null => deps.store.get(taskId),

    /** Save the options from the schedule form. Throws in words for the user when they are invalid. */
    save(taskId: string, raw: unknown): void {
      deps.store.set(taskId, normalizeAutomation(raw));
    },

    remove: (taskId: string): void => deps.store.remove(taskId),

    /** Why this schedule must not start now (beyond "already running", which the caller knows). */
    async blockedReason(task: ScheduledTask): Promise<string | null> {
      const automation = deps.store.get(task.id);
      const branch = deps.store.lastBranch(task.id);
      if (!automation?.draftPullRequest || !branch || !task.workDir) return null;
      return (await pullRequestIsOpen(task.workDir, branch, deps.git)) ? 'The pull request of the previous run is still open. Merge or close it first.' : null;
    },

    /** Called once the run's fresh chat is open: move it into its own worktree. */
    async prepareChat(task: ScheduledTask): Promise<void> {
      const automation = deps.store.get(task.id);
      if (!automation?.worktree) return;
      const branch = await deps.enableWorktree();
      if (!branch) throw new Error('This schedule runs in its own worktree, which needs a Git repository with at least one commit.');
      deps.store.setLastBranch(task.id, branch);
    },

    /** The message the run sends; null for a plain schedule (the caller keeps its own). */
    prompt(task: ScheduledTask, payload?: string): string | null {
      const automation = deps.store.get(task.id);
      return automation ? triggeredRunPrompt(task, automation, payload) : null;
    },

    /**
     * Give the run's chat its own spending cap and stop it (`onOver`) when it is reached, because
     * nobody is there to press Resume. Returns what to call when the run ends.
     */
    watchSpend(task: ScheduledTask, sessionName: string, onOver: () => void): () => void {
      const cap = deps.store.get(task.id)?.maxUsd;
      if (!cap || !deps.spend) return () => undefined;
      deps.spend.setCap(sessionName, cap);
      const stopTimer = (deps.every ?? ((action, ms) => { const id = setInterval(action, ms); return () => clearInterval(id); }))(() => {
        if (deps.spend!.usd(sessionName) >= cap) onOver();
      }, 2_000);
      return () => { stopTimer(); deps.spend!.setCap(sessionName, null); };
    },

    capMs(task: ScheduledTask): number | null {
      const automation = deps.store.get(task.id);
      return automation ? automation.maxMinutes * 60_000 : null;
    },

    /** After a successful run: the draft pull request, as one line for the run's summary. */
    async finish(task: ScheduledTask, folder: string): Promise<string | null> {
      return deps.store.get(task.id)?.draftPullRequest ? openDraftPullRequest(folder, task, deps.git) : null;
    },

    /**
     * Look once at every enabled schedule with an event trigger and start those whose event
     * happened. `start` resolves when the run has finished; runs are started one after another.
     */
    async poll(tasks: readonly ScheduledTask[], isRunning: (taskId: string) => boolean, start: (task: ScheduledTask, payload: string) => Promise<void>): Promise<number> {
      if (polling) return 0;
      polling = true;
      let started = 0;
      try {
        for (const task of tasks) {
          const automation = deps.store.get(task.id);
          if (!task.enabled || !task.workDir || !automation || automation.trigger.kind === 'time' || isRunning(task.id)) continue;
          try {
            const observation = await observeTrigger(task.workDir, automation.trigger, deps.git);
            const decision = decideTrigger(deps.store.triggerState(task.id), observation);
            // Remembered before the run starts: a crash must not start the same event twice.
            deps.store.setTriggerState(task.id, decision.state);
            if (!decision.event) continue;
            const issue = decision.event.kind === 'issue' ? await issueOfEvent(task.workDir, decision.event.number, deps.git) : undefined;
            started++;
            await start(task, triggerPayloadText(decision.event, issue));
          } catch {
            // The host could not be asked (offline, signed out): try again at the next poll.
          }
        }
      } finally {
        polling = false;
      }
      return started;
    },
  };
}

export type TriggeredRuns = ReturnType<typeof createTriggeredRuns>;
