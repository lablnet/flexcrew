/**
 * Running a specialist (subagent) to a report: the one path behind `spawn_subagent` and
 * `message_subagent`, for work the parent waits for and for work it leaves in the background.
 *
 * Everything a specialist does stays inside the calling chat's `AgentScope` (it has none of its
 * own), so the chat's approvals, provider limiter and spending limits apply either way. A
 * background specialist gets its own stop signal, because it outlives the turn that started it.
 */
import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import type { AgentRole } from '../../types/agent.js';
import type { AgentInstance } from '../../types/agent_instance.js';
import { isTurnLimitError } from '../../agent/lifecycle/executeGraph.js';
import { SUBAGENT_FINAL_REPORT_REQUEST, VERIFICATION_FAILED_HEADING, VERIFICATION_HEADING } from '../../prompts/tools/orchestration/spawnSubagent.js';
import { beginBackgroundWork, endBackgroundWork } from '../../services/agent/backgroundWork.js';
import { currentToolSignal, withToolCancellation } from '../../services/agent/interrupt.js';
import { appendSubagentText, recordSubagentReport, recordSubagentStep } from '../../services/agent/subagentActivity.js';
import { markSubagentDone, markSubagentError, markSubagentRunning, updateSubagentTool } from '../../services/agent/subagentRegistry.js';
import { keepSpecialist, type SpecialistFinish } from '../../services/agent/subagentSessions.js';
import { acquireSubagentSlot } from '../../services/agent/subagentSlots.js';
import { extractTextContent } from '../../utils/messageContent.js';
import { toolActivityLabel } from '../../utils/toolResult.js';

/** Characters of a subagent's notes handed back when it wrote no final report. */
const NOTES_LIMIT = 12_000;

/** One run of a specialist. It must already be registered (`registerSubagent`) under `id`. */
export interface SpecialistJob {
  id: string;
  /** The chat it works for. */
  owner: string;
  role: AgentRole;
  /** The name shown for it. */
  title: string;
  /** Tool rounds it may use. */
  rounds: number;
  /** The agent to run; called once a slot is free, so nothing is built for a job that is stopped while waiting. */
  agent(): AgentInstance;
  /** What it is told. */
  prompt: string;
  /**
   * Runs once when the specialist has ended, however it ended (a specialist with its own worktree
   * closes it here). `note` is added to the result the calling agent reads; `reusable: false`
   * means the specialist cannot take a follow-up (its folder is gone).
   */
  finish?(): SpecialistFinish;
  /**
   * A second, independent specialist that checks the report before it is handed back (the caller
   * asked for `verify`). It runs in the same slot, right after the report is written.
   */
  verify?: SpecialistVerification;
}

export interface SpecialistVerification {
  /** The checking agent: a fresh one that has seen nothing of the first one's work. */
  agent(): AgentInstance;
  /** What it is told, given the report to check. */
  prompt(report: string): string;
  /** Tool rounds it may use. */
  rounds: number;
}

export interface SpecialistResult {
  outcome: 'finished' | 'failed' | 'stopped';
  /** The report, or why it failed. */
  text: string;
}

/**
 * What the subagent reports. A model can end on a message without text (it ran out of output
 * tokens while thinking, or stopped after a tool call); then what it wrote along the way is
 * returned, clearly marked, so its work is not lost as an empty report.
 */
function reportOf(subagent: AgentInstance, since: number): string {
  const final = subagent.getLastAiContent().trim();
  if (final) return final;
  const notes = subagent.context.state.messages
    .slice(since)
    .filter((message) => message.getType() === 'ai')
    .map((message) => extractTextContent(message.content).trim())
    .filter(Boolean);
  if (notes.length === 0) return '[NO REPORT] This specialist ended without writing anything. Nothing it was asked about has been checked; run it again with a narrower task.';
  return `[NOTES ONLY] This specialist ended without a final report. These are its notes along the way; treat anything they do not mention as not checked.\n\n${notes.join('\n\n').slice(-NOTES_LIMIT)}`;
}

/**
 * Run the subagent to a report. A subagent that uses up its rounds is asked once for a report of
 * what it has, so a long exploration is never thrown away as an error.
 */
async function runToReport(subagent: AgentInstance, job: SpecialistJob, run: { signal?: AbortSignal; callbacks?: BaseCallbackHandler[] }): Promise<string> {
  const { signal } = run;
  // A follow-up reports only on what it wrote for this message, not on the earlier conversation.
  const since = subagent.context.state.messages.length;
  try {
    await subagent.invoke(job.prompt, undefined, job.rounds, run);
    return reportOf(subagent, since);
  } catch (error) {
    if (signal?.aborted || !isTurnLimitError(error)) throw error;
    try {
      await subagent.invoke(SUBAGENT_FINAL_REPORT_REQUEST, undefined, 1, run);
    } catch (finalError) {
      // A model that still calls tools runs into the limit again; what it wrote so far is used.
      if (signal?.aborted || !isTurnLimitError(finalError)) throw finalError;
    }
    const partial = reportOf(subagent, since);
    return `[INCOMPLETE] This specialist used all ${job.rounds} of its tool rounds, so the report covers only what it got to. Treat anything it does not mention as not checked.\n\n${partial}`;
  }
}

/**
 * Have a second specialist check a report. Its verdicts are appended to the report; when it cannot
 * finish, the report is handed back marked as unchecked, never dropped: the first specialist's
 * work stands either way. A stop is passed on, so a stopped run stays stopped.
 */
async function verifyReport(
  job: SpecialistJob,
  verification: SpecialistVerification,
  report: string,
  wiring: Pick<AgentInstance, 'onToolStart' | 'onToolEnd'>,
  run: { signal?: AbortSignal; callbacks?: BaseCallbackHandler[] },
): Promise<string> {
  recordSubagentStep(job.id, 'Checking the report with a second specialist');
  try {
    const checker = verification.agent();
    // Its steps and text show under the same specialist, after the first one's.
    checker.onToolStart = wiring.onToolStart;
    checker.onToolEnd = wiring.onToolEnd;
    const verdicts = await runToReport(checker, { ...job, rounds: verification.rounds, prompt: verification.prompt(report) }, run);
    return `${VERIFICATION_HEADING}\n${verdicts}`;
  } catch (error) {
    if (run.signal?.aborted) throw error;
    return `${VERIFICATION_FAILED_HEADING} ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Run one job to its result, then let it close what it opened. Never throws: a failure and a stop are results. */
async function runSpecialist(job: SpecialistJob, signal: AbortSignal | undefined): Promise<SpecialistResult> {
  const { result, subagent } = await runToResult(job, signal);
  let finish: SpecialistFinish = {};
  try {
    finish = job.finish?.() ?? {};
  } catch {
    // Closing up must not turn a finished run into a failed one.
  }
  // Kept for follow-ups, with the same closing step, unless what it worked in no longer exists.
  if (subagent && result.outcome === 'finished' && finish.reusable !== false) {
    keepSpecialist(job.owner, job.id, { agent: subagent, role: job.role, title: job.title, rounds: job.rounds, finish: job.finish });
  }
  // A stopped run reports nothing; a finished or failed one says what it left behind.
  return finish.note && result.outcome !== 'stopped' ? { ...result, text: `${result.text}\n\n${finish.note}` } : result;
}

async function runToResult(job: SpecialistJob, signal: AbortSignal | undefined): Promise<{ result: SpecialistResult; subagent?: AgentInstance }> {
  let release: (() => void) | undefined;
  try {
    release = await acquireSubagentSlot(job.owner, signal);
    markSubagentRunning(job.id);
    const subagent = job.agent();

    subagent.onToolStart = (name: unknown, input: unknown) => {
      const action = toolActivityLabel(String(name), input);
      recordSubagentStep(job.id, action);
      updateSubagentTool(job.id, action);
    };
    subagent.onToolEnd = () => {
      updateSubagentTool(job.id, undefined);
    };
    // The text the specialist streams is kept for whoever opens it; it never enters the parent's context.
    const watch = BaseCallbackHandler.fromMethods({
      handleLLMNewToken(token: string) {
        appendSubagentText(job.id, token);
      },
    });

    const wiring = { onToolStart: subagent.onToolStart, onToolEnd: subagent.onToolEnd };
    const own = await runToReport(subagent, job, { signal, callbacks: [watch] });
    const report = job.verify ? `${own}\n\n${await verifyReport(job, job.verify, own, wiring, { signal, callbacks: [watch] })}` : own;
    recordSubagentReport(job.id, report);
    markSubagentDone(job.id);
    return { result: { outcome: 'finished', text: report }, subagent };
  } catch (error) {
    markSubagentError(job.id);
    if (signal?.aborted) return { result: { outcome: 'stopped', text: '' } };
    return { result: { outcome: 'failed', text: error instanceof Error ? error.message : String(error) } };
  } finally {
    release?.();
  }
}

/**
 * Run a specialist and wait for it. The result is what the calling agent reads.
 *
 * @param job The run
 */
export async function runSpecialistNow(job: SpecialistJob): Promise<string> {
  const result = await runSpecialist(job, currentToolSignal());
  if (result.outcome === 'finished') return `[OK] Specialist (${job.role}) finished. Its id is ${job.id}; use message_subagent with that id to ask it a follow-up.\n\n${result.text}`;
  if (result.outcome === 'stopped') return `[STOPPED] The specialist (${job.role}) was stopped before it finished.`;
  return `[ERROR] Specialist execution failed: ${result.text}`;
}

/**
 * Start a specialist and return at once. When it ends, its report is left for the chat's agent
 * (`services/agent/backgroundWork.ts`); a host tells the agent with a new turn. A specialist the
 * user stopped reports nothing.
 *
 * @param job The run
 * @returns What the calling agent is told now
 */
export function runSpecialistInBackground(job: SpecialistJob): string {
  const controller = new AbortController();
  beginBackgroundWork(job.owner, job.id, { controller });
  // Its tools read the stop signal from here, so they follow this specialist's own signal and not
  // the turn's, which ends long before the specialist does.
  void withToolCancellation(controller.signal, () => runSpecialist(job, controller.signal)).then((result) => {
    endBackgroundWork(
      job.owner,
      job.id,
      result.outcome === 'stopped'
        ? undefined
        : { kind: 'specialist', title: job.title, outcome: result.outcome, text: result.outcome === 'failed' ? `It failed before it could report: ${result.text}` : result.text }
    );
  });
  return (
    `[STARTED] Specialist (${job.role}) "${job.title}" is working in the background. Its id is ${job.id}. ` +
    'You will be told when it finishes, in a message that starts with "[Background work finished]". Do not wait for it, do not check on it and do not do its task yourself. ' +
    'Carry on with other work now, or tell the user what is running and end your turn.'
  );
}
