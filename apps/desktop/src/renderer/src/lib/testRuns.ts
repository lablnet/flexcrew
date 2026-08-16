import { testFailuresAsFindings } from '@flexcrew/core/services/testing/testFindings.js';
import type { Finding } from '@flexcrew/core/services/review/findings.js';
import type { TestRunState, TestRunStatus } from '@flexcrew/core/services/testing/testRunManager.js';
import { testReportSummary } from '@flexcrew/core/services/testing/testReports.js';

export type TestTone = 'good' | 'bad' | 'busy' | 'quiet';

export interface TestRunView {
  tone: TestTone;
  /** One line: what is going on or how the last run ended. */
  headline: string;
  /** Counts of the last run, when its output could be read. */
  counts: string | null;
  canRun: boolean;
  canStop: boolean;
  /** Failed tests as findings (file and line when the runner printed them). */
  failures: Finding[];
  /** Failures beyond what the report keeps. */
  hiddenFailures: number;
  /** The end of the output of a run whose format could not be read. */
  rawTail: string;
  message?: string;
  /** Earlier runs of this chat, newest first, one line each. */
  history: Array<{ label: string; tone: TestTone }>;
}

const HEADLINES: Record<TestRunStatus, string> = {
  idle: 'No tests run yet',
  running: 'Running…',
  passed: 'Passed',
  failed: 'Failed',
  stopped: 'Stopped',
  error: 'Could not start',
};

const TONES: Record<TestRunStatus, TestTone> = { idle: 'quiet', running: 'busy', passed: 'good', failed: 'bad', stopped: 'quiet', error: 'bad' };

/** "42 s" or "3 min 5 s"; empty without both times. */
export function formatDuration(startedAt?: number, finishedAt?: number): string {
  if (startedAt === undefined || finishedAt === undefined || finishedAt < startedAt) return '';
  const seconds = Math.max(0, Math.round((finishedAt - startedAt) / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export function testRunView(state: TestRunState | null, hasCommand: boolean): TestRunView {
  const status = state?.status ?? 'idle';
  const report = state?.report ?? null;
  const duration = formatDuration(state?.startedAt, state?.finishedAt);
  const headline = `${HEADLINES[status]}${state?.command && status !== 'idle' ? ` · ${state.command.name}` : ''}${duration ? ` · ${duration}` : ''}`;
  const failures = report && report.failures.length ? testFailuresAsFindings(report, state?.command?.command ?? 'tests').findings : [];
  return {
    tone: TONES[status],
    headline,
    counts: report ? testReportSummary(report) : null,
    canRun: hasCommand && status !== 'running',
    canStop: status === 'running',
    failures,
    hiddenFailures: report ? Math.max(0, report.failed - report.failures.length) : 0,
    rawTail: state?.tail ?? '',
    history: (state?.history ?? []).map(run => ({
      label: `${HEADLINES[run.status]} · ${run.name}${run.passed !== null ? ` · ${run.failed ?? 0} failed, ${run.passed} passed` : ''}${formatDuration(0, run.durationMs) ? ` · ${formatDuration(0, run.durationMs)}` : ''}`,
      tone: TONES[run.status],
    })),
    ...(state?.message ? { message: state.message } : {}),
  };
}

/** A path the runner printed, made absolute inside `root`; null when it would leave the folder. */
export function resolveFailurePath(root: string | null | undefined, file: string): string | null {
  if (!root || !file || file === 'tests' || file.includes('\0')) return null;
  const isAbsolute = file.startsWith('/') || /^[A-Za-z]:[\\/]/.test(file);
  const parts = (isAbsolute ? file : `${root}/${file}`).split(/[\\/]+/);
  const stack: string[] = [];
  for (const part of parts) {
    if (part === '..') stack.pop();
    else if (part && part !== '.') stack.push(part);
  }
  const base = root.split(/[\\/]+/).filter(Boolean);
  const inside = base.every((segment, index) => stack[index] === segment) && stack.length > base.length;
  if (!inside) return null;
  return `${/^[A-Za-z]:/.test(root) ? '' : '/'}${stack.join('/')}`;
}
