/**
 * What each subagent is doing, for a person watching it work: the tools it ran, the text it is
 * writing now, and its final report.
 *
 * Kept apart from the registry on purpose. Registry entries travel with every chat-state update,
 * so they stay small; this record can be large and is read only when someone opens a subagent.
 * Everything is bounded and in memory: it is a view of a running turn, not history.
 */
import type { SubagentActivity, SubagentStep } from '../../types/subagent.js';

export const SUBAGENT_ACTIVITY_LIMITS = {
  /** Subagents remembered at once; the oldest is forgotten first. */
  records: 60,
  /** Steps kept per subagent; the earliest are dropped. */
  steps: 200,
  /** Characters of a step's label. */
  stepLabel: 200,
  /** Characters of live text kept (its end, which is what is being written). */
  text: 12_000,
  /** Characters of the final report kept. */
  report: 60_000,
} as const;

interface ActivityRecord {
  steps: SubagentStep[];
  droppedSteps: number;
  text: string;
  report?: string;
}

const records = new Map<string, ActivityRecord>();

function recordOf(id: string): ActivityRecord {
  let record = records.get(id);
  if (!record) {
    record = { steps: [], droppedSteps: 0, text: '' };
    records.set(id, record);
    // A Map iterates in insertion order, so the first key is the oldest subagent.
    while (records.size > SUBAGENT_ACTIVITY_LIMITS.records) records.delete(records.keys().next().value as string);
  }
  return record;
}

/**
 * Record that a subagent started a tool. The text it was writing belongs to the step before, so
 * the live text starts again.
 *
 * @param id Subagent identifier
 * @param label What the tool call does, in words
 * @param now Clock, injectable for tests
 */
export function recordSubagentStep(id: string, label: string, now: () => Date = () => new Date()): void {
  const record = recordOf(id);
  record.steps.push({ label: label.slice(0, SUBAGENT_ACTIVITY_LIMITS.stepLabel), at: now().toISOString() });
  if (record.steps.length > SUBAGENT_ACTIVITY_LIMITS.steps) {
    record.steps.shift();
    record.droppedSteps++;
  }
  record.text = '';
}

/**
 * Add text the subagent's model is streaming.
 *
 * @param id Subagent identifier
 * @param chunk The new piece of text
 */
export function appendSubagentText(id: string, chunk: string): void {
  if (!chunk) return;
  const record = recordOf(id);
  record.text = (record.text + chunk).slice(-SUBAGENT_ACTIVITY_LIMITS.text);
}

/**
 * Keep the subagent's final report.
 *
 * @param id Subagent identifier
 * @param report The report it returned to its parent
 */
export function recordSubagentReport(id: string, report: string): void {
  const record = recordOf(id);
  record.report = report.slice(0, SUBAGENT_ACTIVITY_LIMITS.report);
  record.text = '';
}

/**
 * A copy of what is known about a subagent's work; empty for an unknown id.
 *
 * @param id Subagent identifier
 */
export function getSubagentActivity(id: string): SubagentActivity {
  const record = records.get(id);
  if (!record) return { steps: [], droppedSteps: 0, text: '' };
  return {
    steps: record.steps.map((step) => ({ ...step })),
    droppedSteps: record.droppedSteps,
    text: record.text,
    ...(record.report === undefined ? {} : { report: record.report }),
  };
}

/** Forget everything (tests, and a host shutting down). */
export function clearSubagentActivity(): void {
  records.clear();
}
