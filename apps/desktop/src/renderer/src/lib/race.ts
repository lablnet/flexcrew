import type { CandidateReport } from '@flexcrew/core/services/race/raceGroup.js';

/** Pure view rules of the race dialog. */

export const RACE_MIN_MODELS = 2;

/** Add or remove a model from the selection, never going over the cap. */
export function toggleRaceModel(selected: readonly string[], model: string, max: number): string[] {
  if (selected.includes(model)) return selected.filter(entry => entry !== model);
  return selected.length >= max ? [...selected] : [...selected, model];
}

/** Why the Start button is off, or null when the race can start. */
export function raceStartProblem(selected: readonly string[], prompt: string, problem: string | undefined): string | null {
  if (problem) return problem;
  if (selected.length < RACE_MIN_MODELS) return `Choose at least ${RACE_MIN_MODELS} models.`;
  if (!prompt.trim()) return 'Write the task.';
  if (prompt.trim().startsWith('/')) return 'A race needs a task in words, not a command.';
  return null;
}

const STATE_TEXT: Record<CandidateReport['state'], string> = { working: 'Working', waiting: 'Needs your answer', finished: 'Finished' };

/** "3m 05s", "42s", or "—" when the time is not known. */
export function formatElapsed(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return '—';
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m ${String(seconds % 60).padStart(2, '0')}s` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

/** One candidate as the compare view shows it. */
export function candidateSummary(candidate: CandidateReport): { state: string; changes: string; cost: string; time: string; tests: string } {
  return {
    time: formatElapsed(candidate.elapsedMs),
    tests: candidate.testsRunning ? 'Tests running…' : !candidate.tests ? 'No test run' : candidate.tests.failed > 0 ? `Tests: ${candidate.tests.failed} failed, ${candidate.tests.passed} passed` : `Tests: ${candidate.tests.passed} passed`,
    state: !candidate.exists ? 'Deleted' : candidate.kept ? 'Kept' : STATE_TEXT[candidate.state],
    changes: candidate.filesChanged === 0 ? 'No changes yet' : `${candidate.filesChanged} file${candidate.filesChanged === 1 ? '' : 's'} · +${candidate.additions} −${candidate.deletions}`,
    cost: candidate.tokens === 0 ? '—' : `${candidate.tokens.toLocaleString()} tokens${candidate.costUsd > 0 ? ` · $${candidate.costUsd.toFixed(candidate.costUsd < 1 ? 3 : 2)}` : ''}`,
  };
}

/** The model part of `provider:model`, for a column title. */
export function modelName(id: string): string {
  return id.slice(id.indexOf(':') + 1) || id;
}
