/**
 * Desktop side of a model race. Rules (how many models, the cap, what "keep" archives) are in
 * core `services/race/raceGroup.ts`; this creates one Code chat per model, each with its own
 * model and worktree, starts the same task in each, and reports how they are doing.
 * Dependencies are injected so it is tested without Electron.
 */
import { randomUUID } from 'node:crypto';
import {
  RaceError, chatsToArchive, raceCapacityProblem, raceCostNotice, validateRaceRequest,
  type CandidateReport, type RaceGroup, type RaceResult, type RaceStore,
} from '@flexcrew/core/services/race/raceGroup.js';
import { enabledModelChoices, type ChatModelStore } from '@flexcrew/core/services/settings/chatModel.js';
import type { RaceOptions, RaceReport } from '../../shared/types/race.js';
import type { AppSettings } from '@flexcrew/core/services/settings/types.js';

export interface RaceHostDeps {
  settings(): AppSettings;
  models: ChatModelStore;
  races: RaceStore;
  /** The Code folder of the open chat, when a Code chat is open and idle enough to leave. */
  current(): { folder: string | null; mode: string; processing: boolean; remote?: boolean } | null;
  canUseWorktree(folder: string): boolean;
  running(): readonly string[];
  waiting(): readonly string[];
  maxRunning(): number;
  /** A chat name that no chat has yet. */
  newChatName(): string;
  /** Open a new Code chat with this name in the same folder. */
  createChat(sessionName: string): Promise<void>;
  /** Give the open chat its own worktree. */
  enableWorktree(): Promise<void>;
  /** Start a turn in the open chat; resolves once it is running (or says it did not start). */
  startTurn(text: string): Promise<boolean>;
  chatExists(sessionName: string): Promise<boolean>;
  archive(sessionName: string): Promise<void>;
  /** Size of what a chat changed in its worktree; null when it cannot be read. */
  changes(folder: string, sessionName: string): { files: number; additions: number; deletions: number } | null;
  usage(sessionName: string): { tokens: number; usd: number };
  /** Counts from the last test run the chat's agent made, if it made one. */
  tests(sessionName: string): Promise<{ passed: number; failed: number } | null>;
  /** Start the project's tests in the candidate's worktree; returns why not when it cannot. */
  startTests(folder: string, sessionName: string): string | null | Promise<string | null>;
  /** The run started from the race for this chat: running, or its last counts. */
  testRun(sessionName: string): { running: boolean; counts: { passed: number; failed: number } | null } | null;
  now?(): Date;
}

export function createRaceHost(deps: RaceHostDeps) {
  // When each candidate was first seen finished while the results were being watched; kept in memory only.
  const finishedAt = new Map<string, number>();
  const seenWorking = new Set<string>();
  function folderProblem(): { folder?: string; problem?: string } {
    const open = deps.current();
    if (!open || open.mode !== 'build') return { problem: 'A race runs in Code. Open a Code chat with a project folder first.' };
    if (!open.folder) return { problem: 'Choose a project folder first.' };
    // Without worktrees every model would edit the same files.
    if (!deps.canUseWorktree(open.folder)) return { problem: 'A race gives each model its own worktree, so the folder must be a Git repository with at least one commit.' };
    return { folder: open.folder };
  }

  return {
    options(): RaceOptions {
      const models = enabledModelChoices(deps.settings());
      const { problem } = folderProblem();
      return { models, maxModels: 4, problem: problem ?? (models.length < 2 ? 'Enable at least two models in Settings to race them.' : undefined) };
    },

    notice: (models: number) => raceCostNotice(models),

    /** Create the chats and start the task in each. Stops at the first chat that cannot start and says which ones run. */
    async start(input: unknown): Promise<RaceGroup> {
      const raw = (input && typeof input === 'object' ? input : {}) as { models?: unknown; prompt?: unknown };
      const { models, prompt } = validateRaceRequest({ models: raw.models, prompt: raw.prompt }, enabledModelChoices(deps.settings()).map(choice => choice.id));
      const { folder, problem } = folderProblem();
      if (!folder) throw new RaceError(problem!);
      if (deps.current()?.processing) throw new RaceError('Wait for the current task to finish, or stop it, before starting a race.');
      const capacity = raceCapacityProblem(models.length, deps.running().length, deps.maxRunning());
      if (capacity) throw new RaceError(capacity);

      const group: RaceGroup = { id: randomUUID(), prompt, createdAt: (deps.now?.() ?? new Date()).toISOString(), folder, candidates: [] };
      for (const model of models) {
        const sessionName = deps.newChatName();
        // The chat must know its model before it is created, so it boots with it.
        deps.models.set(sessionName, model);
        try {
          await deps.createChat(sessionName);
          await deps.enableWorktree();
          if (!(await deps.startTurn(prompt))) throw new RaceError(`The chat for ${model} did not start.`);
        } catch (error) {
          // What already runs keeps running and stays in the race; the user is told what is missing.
          if (group.candidates.length) deps.races.save(group);
          else deps.models.remove(sessionName);
          const reason = error instanceof Error ? error.message : String(error);
          throw new RaceError(group.candidates.length ? `${group.candidates.length} of ${models.length} models started. ${model} did not: ${reason}` : `The race did not start: ${reason}`);
        }
        group.candidates.push({ sessionName, model });
        deps.races.save(group);
      }
      return group;
    },

    list: (): RaceGroup[] => deps.races.list(),

    async report(id: unknown): Promise<RaceReport> {
      const group = typeof id === 'string' ? deps.races.get(id) : undefined;
      if (!group) throw new RaceError('That race no longer exists.');
      const running = new Set(deps.running());
      const waiting = new Set(deps.waiting());
      const candidates: CandidateReport[] = [];
      const results: Record<string, RaceResult> = { ...group.results };
      let remembered = false;
      for (const candidate of group.candidates) {
        const changes = deps.changes(group.folder, candidate.sessionName);
        const run = deps.testRun(candidate.sessionName);
        const live = deps.usage(candidate.sessionName);
        const stored = results[candidate.sessionName];
        const state = waiting.has(candidate.sessionName) ? 'waiting' : running.has(candidate.sessionName) ? 'working' : 'finished';
        const key = `${group.id}|${candidate.sessionName}`;
        const now = (deps.now?.() ?? new Date()).getTime();
        // The time is known for a chat that was seen working and then seen finishing, or is working now.
        let elapsedMs: number | null = null;
        if (state === 'finished') {
          if (seenWorking.has(key) && !finishedAt.has(key)) finishedAt.set(key, now);
          const end = finishedAt.get(key);
          elapsedMs = end === undefined ? null : Math.max(0, end - Date.parse(group.createdAt));
        } else {
          seenWorking.add(key);
          finishedAt.delete(key);
          elapsedMs = Math.max(0, now - Date.parse(group.createdAt));
        }
        // Usage is counted in memory, so after a restart it reads zero: what was saved takes over.
        const usage = live.tokens === 0 && stored ? { tokens: stored.tokens, usd: stored.costUsd } : live;
        if (state === 'finished' && elapsedMs === null && stored) elapsedMs = stored.elapsedMs;
        if (state === 'finished' && (usage.tokens > 0 || elapsedMs !== null)
          && (stored?.tokens !== usage.tokens || stored?.costUsd !== usage.usd || stored?.elapsedMs !== elapsedMs)) {
          results[candidate.sessionName] = { tokens: usage.tokens, costUsd: usage.usd, elapsedMs };
          remembered = true;
        }
        candidates.push({
          ...candidate,
          state,
          elapsedMs,
          filesChanged: changes?.files ?? 0, additions: changes?.additions ?? 0, deletions: changes?.deletions ?? 0,
          tokens: usage.tokens, costUsd: usage.usd,
          tests: run && !run.running && run.counts ? run.counts : await deps.tests(candidate.sessionName).catch(() => null),
          testsRunning: run?.running === true,
          exists: await deps.chatExists(candidate.sessionName),
          kept: group.kept === candidate.sessionName,
        });
      }
      if (remembered) deps.races.save({ ...group, results });
      return { group, candidates };
    },

    /**
     * Run the project's tests in each finished candidate's own worktree, so the models can be compared on
     * the same check. The user's click; nothing is sent to any chat. Returns what could not start.
     */
    async runTests(id: unknown): Promise<string[]> {
      const group = typeof id === 'string' ? deps.races.get(id) : undefined;
      if (!group) throw new RaceError('That race no longer exists.');
      const working = new Set([...deps.running(), ...deps.waiting()]);
      const problems: string[] = [];
      for (const candidate of group.candidates) {
        if (!(await deps.chatExists(candidate.sessionName))) continue;
        // Files are still changing while the model works; the result would mean nothing.
        if (working.has(candidate.sessionName)) { problems.push(`${candidate.model} is still working.`); continue; }
        const problem = await deps.startTests(group.folder, candidate.sessionName);
        if (problem) problems.push(`${candidate.model}: ${problem}`);
      }
      return problems;
    },

    /** Keep one candidate and archive the others. Nothing is deleted: worktrees follow the normal cleanup rules. */
    async keep(id: unknown, sessionName: unknown): Promise<RaceGroup> {
      const group = typeof id === 'string' ? deps.races.get(id) : undefined;
      if (!group) throw new RaceError('That race no longer exists.');
      if (typeof sessionName !== 'string') throw new RaceError('Choose the chat to keep.');
      const others = chatsToArchive(group, sessionName);
      const busy = others.filter(name => deps.running().includes(name));
      if (busy.length) throw new RaceError('Other candidates are still working. Stop them or wait before keeping one.');
      for (const name of others) if (await deps.chatExists(name)) await deps.archive(name);
      const kept = { ...group, kept: sessionName };
      deps.races.save(kept);
      return kept;
    },
  };
}

export type RaceHost = ReturnType<typeof createRaceHost>;
