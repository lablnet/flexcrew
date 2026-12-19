/**
 * The local record of steps the safety rules flagged: asked the user about, or refused. Pure and
 * free of Node imports. It is the only trace Flex Pilot keeps of a single action besides the run
 * history, so it is text only, bounded, and redacted: a typing line keeps its verb and target but
 * never what was typed, and app text is one plain line. It stays on this computer; the user sees
 * it in Settings and can delete it.
 */

import { plainLine } from '../../../utils/text/plainLine.js';
import { recordedLine } from '../history/runHistory.js';

export const MAX_FLAGGED_STEPS = 100;
const MAX_LINE_CHARS = 300;
const MAX_REASON_CHARS = 300;
const MAX_APP_CHARS = 200;

/** What became of the step: the user said yes, no or did not answer, or the rules refused it. */
export type FlaggedOutcome = 'allowed' | 'declined' | 'refused' | 'planned';

export interface FlaggedStep {
  at: number;
  app: string | null;
  line: string;
  reason: string;
  outcome: FlaggedOutcome;
}

const OUTCOMES: readonly FlaggedOutcome[] = ['allowed', 'declined', 'refused', 'planned'];

/**
 * The record of one flagged step. `asked` says whether the user was asked (a confirmation) or the
 * rules refused it outright; `ran` whether it went ahead; a dry run only plans.
 */
export function flaggedStep(input: { at: number; app: string | null; line: string; reason: string; asked: boolean; ran: boolean; dryRun: boolean }): FlaggedStep {
  const outcome: FlaggedOutcome = input.dryRun ? 'planned' : input.ran ? 'allowed' : input.asked ? 'declined' : 'refused';
  return clean({ at: input.at, app: input.app, line: input.line, reason: input.reason, outcome });
}

/** The list with `step` added, newest first and bounded. */
export function withFlaggedStep(steps: readonly FlaggedStep[], step: FlaggedStep): FlaggedStep[] {
  return [step, ...steps].slice(0, MAX_FLAGGED_STEPS);
}

/** Records read back from disk: anything malformed is dropped and the rest redacted again. */
export function parseFlaggedSteps(raw: unknown): FlaggedStep[] {
  if (!Array.isArray(raw)) return [];
  const out: FlaggedStep[] = [];
  for (const item of raw.slice(0, MAX_FLAGGED_STEPS)) {
    if (typeof item !== 'object' || item === null) continue;
    const r = item as Record<string, unknown>;
    if (typeof r.at !== 'number' || !Number.isFinite(r.at) || r.at < 0) continue;
    if (r.app !== null && typeof r.app !== 'string') continue;
    if (typeof r.line !== 'string' || typeof r.reason !== 'string' || !OUTCOMES.includes(r.outcome as FlaggedOutcome)) continue;
    out.push(clean({ at: r.at, app: r.app as string | null, line: r.line, reason: r.reason, outcome: r.outcome as FlaggedOutcome }));
  }
  return out;
}

function clean(step: FlaggedStep): FlaggedStep {
  return {
    ...step,
    app: step.app ? plainLine(step.app, MAX_APP_CHARS) || null : null,
    line: plainLine(recordedLine(step.line), MAX_LINE_CHARS),
    reason: plainLine(step.reason, MAX_REASON_CHARS),
  };
}
