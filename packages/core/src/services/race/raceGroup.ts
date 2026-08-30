/**
 * A model race: the same first message given to two to four models, each in its own Code chat and
 * worktree, so their results can be compared and one kept. Pure rules plus a small store; hosts
 * create the chats and report what each one did.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

export const RACE_LIMITS = { minModels: 2, maxModels: 4, promptChars: 8000, groups: 20 } as const;

export interface RaceCandidate {
  sessionName: string;
  /** `provider:model`. */
  model: string;
}

export interface RaceGroup {
  id: string;
  prompt: string;
  createdAt: string;
  /** Project the race runs in. */
  folder: string;
  candidates: RaceCandidate[];
  /** The chat the user kept; the others were archived. */
  kept?: string;
  /** What each finished candidate used and how long it took, kept so the comparison survives a restart. */
  results?: Record<string, RaceResult>;
}

/** What is remembered of a candidate once it was seen finishing. */
export interface RaceResult {
  tokens: number;
  costUsd: number;
  elapsedMs: number | null;
}

export class RaceError extends Error {}

/** Validate what the user chose. Throws `RaceError` in words for them. */
export function validateRaceRequest(input: { models: unknown; prompt: unknown }, available: readonly string[]): { models: string[]; prompt: string } {
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  if (!prompt) throw new RaceError('Write the task the models should work on.');
  if (prompt.length > RACE_LIMITS.promptChars) throw new RaceError(`Keep the task under ${RACE_LIMITS.promptChars} characters.`);
  // A race is a task, not a command: a slash command would run once per model.
  if (prompt.startsWith('/')) throw new RaceError('A race needs a task in words, not a command.');
  if (!Array.isArray(input.models) || !input.models.every(model => typeof model === 'string')) throw new RaceError('Choose the models to race.');
  const models = [...new Set(input.models as string[])];
  if (models.length < RACE_LIMITS.minModels) throw new RaceError(`Choose at least ${RACE_LIMITS.minModels} different models.`);
  if (models.length > RACE_LIMITS.maxModels) throw new RaceError(`Choose at most ${RACE_LIMITS.maxModels} models.`);
  const unknown = models.find(model => !available.includes(model));
  if (unknown) throw new RaceError(`${unknown} is not enabled in Settings.`);
  return { models, prompt };
}

/** Why a race cannot start now, or null. Each candidate is a working chat and counts toward the cap. */
export function raceCapacityProblem(models: number, running: number, maxRunning: number): string | null {
  if (running + models <= maxRunning) return null;
  return running === 0
    ? `A race of ${models} models needs ${models} chats working at once, but "Maximum running chats" is ${maxRunning}. Raise it in Settings or choose fewer models.`
    : `${running} chat${running === 1 ? ' is' : 's are'} already working and "Maximum running chats" is ${maxRunning}. Wait for them, or choose fewer models.`;
}

/** Said before a race starts: the task is paid for once per model. */
export function raceCostNotice(models: number): string {
  return `The task runs ${models} times, once per model, and is paid for ${models} times. Each run counts toward your spending limits and has its own worktree and branch.`;
}

export type CandidateState = 'working' | 'waiting' | 'finished';

export interface CandidateReport extends RaceCandidate {
  state: CandidateState;
  filesChanged: number;
  additions: number;
  deletions: number;
  tokens: number;
  costUsd: number;
  /** Time since the race started: still running, or until it was seen finishing. Null when it finished before anyone was looking (not known). */
  elapsedMs: number | null;
  /** The last test run the candidate's agent made (its `run_tests` output), or null when it never ran any. */
  tests: { passed: number; failed: number } | null;
  /** A test run started from the race is going in this candidate's worktree. */
  testsRunning: boolean;
  /** The chat still exists (it may have been deleted since). */
  exists: boolean;
  kept: boolean;
}

/** Which chats "Keep this one" archives: every other candidate. The kept chat must be in the race. */
export function chatsToArchive(group: RaceGroup, keep: string): string[] {
  if (!group.candidates.some(candidate => candidate.sessionName === keep)) throw new RaceError('That chat is not part of this race.');
  return group.candidates.filter(candidate => candidate.sessionName !== keep).map(candidate => candidate.sessionName);
}

function isGroup(value: unknown): value is RaceGroup {
  const raw = value as Partial<RaceGroup> | null;
  return !!raw && typeof raw.id === 'string' && typeof raw.prompt === 'string' && typeof raw.createdAt === 'string' && typeof raw.folder === 'string'
    && Array.isArray(raw.candidates) && raw.candidates.every(candidate => !!candidate && typeof candidate.sessionName === 'string' && typeof candidate.model === 'string')
    && (raw.kept === undefined || typeof raw.kept === 'string')
    && (raw.results === undefined || (!!raw.results && typeof raw.results === 'object' && !Array.isArray(raw.results) && Object.values(raw.results).every(result => (
      !!result && Number.isFinite(result.tokens) && Number.isFinite(result.costUsd) && (result.elapsedMs === null || Number.isFinite(result.elapsedMs))))));
}

/** The most recent races, newest first, in one small file. */
export class RaceStore {
  constructor(private readonly file: string) {}

  list(): RaceGroup[] {
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return Array.isArray(raw) ? raw.filter(isGroup).slice(0, RACE_LIMITS.groups) : [];
    } catch {
      return [];
    }
  }

  get(id: string): RaceGroup | undefined {
    return this.list().find(group => group.id === id);
  }

  /** The race a chat belongs to, if any. */
  ofChat(sessionName: string): RaceGroup | undefined {
    return this.list().find(group => group.candidates.some(candidate => candidate.sessionName === sessionName));
  }

  save(group: RaceGroup): void {
    const next = [group, ...this.list().filter(existing => existing.id !== group.id)].slice(0, RACE_LIMITS.groups);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(next));
    fs.renameSync(temporary, this.file);
  }
}
