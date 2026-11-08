import type { PullRequestStatus } from './types.js';

export type Tone = 'good' | 'warn' | 'bad' | 'neutral';

/** One line saying where the pull request stands, and how worried to look. */
export function describePullRequest(pr: PullRequestStatus): { text: string; tone: Tone } {
  if (pr.state === 'merged') return { text: 'Merged', tone: 'good' };
  if (pr.state === 'closed') return { text: 'Closed without merging', tone: 'neutral' };
  const parts: string[] = [pr.draft ? 'Draft' : 'Open'];
  const { total, passed, failed, running } = pr.checks;
  if (total) parts.push(failed ? `${failed} of ${total} checks failing` : running ? `${running} of ${total} checks running` : `all ${total} checks passed`);
  else parts.push('no checks');
  if (pr.mergeState === 'dirty') parts.push('has merge conflicts');
  else if (pr.mergeState === 'behind') parts.push('behind its base');
  else if (pr.mergeState === 'blocked' && !failed && !running) parts.push('waiting for review or rules');
  const tone: Tone = failed || pr.mergeState === 'dirty' ? 'bad' : running || pr.mergeState === 'behind' || pr.mergeState === 'blocked' ? 'warn' : total && pr.mergeState === 'clean' ? 'good' : 'neutral';
  return { text: parts.join(' · '), tone };
}

/** `https://github.com/o/r(.git)` or `o/r` as `o/r`; null when it is not a repository. */
export function normalizeRepo(value: string): string | null {
  const match = /^(?:https?:\/\/github\.com\/)?([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(value.trim());
  return match?.[1] ?? null;
}
