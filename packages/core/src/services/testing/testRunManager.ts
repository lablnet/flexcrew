/**
 * Test runs started by the user from the Tests pane. One run at a time per chat; the output is
 * read with `parseTestReport` when the command ends. A run starts only from the user's click (the
 * host calls `start`), never from a tool, so like the terminal it is not wrapped in the protected
 * shell; the agent has its own `run_tests` tool behind the `shell` approval.
 *
 * Process, clock and timers are injected so the rules are tested without a real process.
 */
import { readPackageScripts } from '../../utils/projectRunner.js';
import { LaunchConfigError } from '../preview/launchConfig.js';
import { TerminalOutputBuffer, normalizeTerminalText } from '../terminal/outputBuffer.js';
import type { TerminalProcess, TerminalProcessFactory } from '../terminal/ports.js';
import { availableTestCommands, chooseTestCommand, singleTestCommand, type OfferedTestCommand } from './testCommands.js';
import { parseTestReport, type TestReport } from './testReports.js';

export const TEST_RUN_LIMITS = {
  /** Output kept for parsing (the most recent part). */
  bufferChars: 2_000_000,
  /** Output shown when no format could be read. */
  tailChars: 20_000,
  /** A run that is still going after this long is stopped. */
  maxMs: 15 * 60_000,
  /** Finished runs remembered per chat. */
  history: 10,
  /** Chats with a remembered run. */
  owners: 50,
} as const;

export type TestRunStatus = 'idle' | 'running' | 'passed' | 'failed' | 'stopped' | 'error';

/** One finished run, kept so the pane can show how the tests have been going. */
export interface TestRunSummary {
  name: string;
  status: TestRunStatus;
  startedAt: number;
  durationMs: number;
  passed: number | null;
  failed: number | null;
}

export interface TestRunState {
  owner: string;
  /** The last finished runs of this chat, newest first. */
  history: TestRunSummary[];
  status: TestRunStatus;
  /** The command that is running or ran last. */
  command?: { name: string; command: string };
  startedAt?: number;
  finishedAt?: number;
  exitCode?: number | null;
  /** Read from the output when it is in a format we know; null means the output is shown as it is. */
  report: TestReport | null;
  /** The end of the output, for a run whose format could not be read. Plain text, untrusted. */
  tail: string;
  /** Why a run could not start or ended abnormally. */
  message?: string;
}

export interface TestRunManagerDeps {
  processes: TerminalProcessFactory;
  environment(): NodeJS.ProcessEnv;
  now(): number;
  setTimer(action: () => void, ms: number): () => void;
  /** The command line is run by a POSIX shell even when this process is on Windows (a machine reached over ssh or WSL). */
  posixShell?: boolean;
}

export class TestRunError extends Error {}

interface Entry {
  state: TestRunState;
  buffer: TerminalOutputBuffer;
  process?: TerminalProcess;
  cancelTimer?: () => void;
  stopRequested: boolean;
  /** The chat was forgotten; a late exit must not bring its history back. */
  closed?: boolean;
  /** The command as offered, before any narrowing, and the package script behind it. */
  base: { command: string; script?: string; filter?: string };
}

export class TestRunManager {
  private readonly entries = new Map<string, Entry>();
  private readonly histories = new Map<string, TestRunSummary[]>();
  private readonly listeners = new Set<(state: TestRunState) => void>();

  constructor(private readonly deps: TestRunManagerDeps) {}

  subscribe(listener: (state: TestRunState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The commands this folder offers (launch.json, package scripts, detected); empty with a reason when unreadable. */
  commands(cwd: string): { commands: OfferedTestCommand[]; problem?: string } {
    try {
      return { commands: availableTestCommands(cwd) };
    } catch (error) {
      if (error instanceof LaunchConfigError) return { commands: [], problem: error.message };
      throw error;
    }
  }

  snapshot(owner: string): TestRunState {
    return this.entries.get(owner)?.state ?? { owner, history: this.histories.get(owner) ?? [], status: 'idle', report: null, tail: '' };
  }

  /** Start `name` (or the default test command) in `cwd`. Throws `TestRunError` in words for the user. */
  start(owner: string, cwd: string, name?: string, only?: { failure: number }): TestRunState {
    if (this.entries.get(owner)?.state.status === 'running') throw new TestRunError('Tests are already running in this chat. Stop them first.');
    const { commands, problem } = this.commands(cwd);
    if (problem) throw new TestRunError(problem);
    const choice = chooseTestCommand(commands, name);
    if (!choice.ok) throw new TestRunError(choice.reason);
    const script = choice.command.source === 'package.json' ? readPackageScripts(cwd)?.scripts[choice.command.name] : undefined;
    return this.startCommand(owner, cwd, { name: choice.command.name, command: choice.command.command, script, filter: choice.command.filter }, only);
  }

  /**
   * Start a command that was already chosen (by `start`, or by a host that found the commands
   * somewhere this process cannot read, like a project on another machine).
   */
  startCommand(owner: string, cwd: string, chosen: { name: string; command: string; script?: string; filter?: string }, only?: { failure: number }): TestRunState {
    if (this.entries.get(owner)?.state.status === 'running') throw new TestRunError('Tests are already running in this chat. Stop them first.');
    let commandLine = chosen.command;
    let label = chosen.name;
    if (only) {
      // Narrowed from the last run of this chat: the renderer names a failure's position, never a command.
      const previous = this.entries.get(owner)?.state;
      const failure = previous?.report?.failures[only.failure];
      if (!failure) throw new TestRunError('That failed test is not in the last run any more. Run all the tests again.');
      const base = this.entries.get(owner)!.base;
      const narrowed = singleTestCommand(base.command, failure, base.script, base.filter, this.deps.posixShell || process.platform !== 'win32' ? 'posix' : 'cmd');
      if (!narrowed) throw new TestRunError('This project\'s test runner cannot run one test on its own. Run all the tests again.');
      commandLine = narrowed;
      label = `${previous!.command?.name.split(': ')[0] ?? chosen.name}: ${failure.name.slice(0, 60)}`;
    }
    this.makeRoom(owner);

    const previousBase = only ? this.entries.get(owner)!.base : undefined;
    const entry: Entry = {
      base: previousBase ?? { command: chosen.command, script: chosen.script, filter: chosen.filter },
      buffer: new TerminalOutputBuffer(TEST_RUN_LIMITS.bufferChars),
      stopRequested: false,
      state: { owner, history: this.histories.get(owner) ?? [], status: 'running', command: { name: label, command: commandLine }, startedAt: this.deps.now(), report: null, tail: '' },
    };
    this.entries.set(owner, entry);
    try {
      entry.process = this.deps.processes.spawn({ command: commandLine, cwd, env: this.deps.environment() });
    } catch (error) {
      this.finish(entry, 'error', null, error instanceof Error ? error.message : String(error));
      return entry.state;
    }
    entry.process.onData(data => entry.buffer.append(data));
    entry.process.onExit(code => this.finish(entry, undefined, code));
    // A run that never ends must not hold the chat's slot forever.
    entry.cancelTimer = this.deps.setTimer(() => {
      if (entry.state.status !== 'running') return;
      entry.stopRequested = true;
      entry.state.message = `Stopped after ${Math.round(TEST_RUN_LIMITS.maxMs / 60_000)} minutes.`;
      entry.process?.kill();
    }, TEST_RUN_LIMITS.maxMs);
    this.emit(entry.state);
    return entry.state;
  }

  stop(owner: string): void {
    const entry = this.entries.get(owner);
    if (entry?.state.status !== 'running') return;
    entry.stopRequested = true;
    entry.process?.kill();
  }

  /** Forget a chat's run (chat deleted); a running one is stopped first. */
  closeOwner(owner: string): void {
    const entry = this.entries.get(owner);
    // Forgotten first: when the killed process reports its exit, `finish` must find nobody to write a history for.
    entry?.cancelTimer?.();
    if (entry) entry.closed = true;
    this.stop(owner);
    this.entries.delete(owner);
    this.histories.delete(owner);
  }

  shutdown(): void {
    for (const owner of [...this.entries.keys()]) this.closeOwner(owner);
  }

  private makeRoom(owner: string): void {
    if (this.entries.has(owner) || this.entries.size < TEST_RUN_LIMITS.owners) return;
    // Drop the oldest finished run; running ones are never dropped.
    const oldest = [...this.entries.entries()].find(([, entry]) => entry.state.status !== 'running');
    if (oldest) { this.entries.delete(oldest[0]); this.histories.delete(oldest[0]); }
  }

  private finish(entry: Entry, forced: TestRunStatus | undefined, code: number | null, message?: string): void {
    if (entry.state.status !== 'running') return;
    entry.cancelTimer?.();
    if (entry.closed) { entry.state = { ...entry.state, status: 'stopped' }; return; }
    const text = normalizeTerminalText(entry.buffer.raw());
    const report = parseTestReport(text);
    const status: TestRunStatus = forced ?? (entry.stopRequested ? 'stopped' : code === 0 && (report?.failed ?? 0) === 0 ? 'passed' : 'failed');
    entry.state = {
      ...entry.state,
      status,
      finishedAt: this.deps.now(),
      exitCode: code,
      report,
      // Only worth showing when nothing could be read from it.
      tail: report ? '' : text.slice(-TEST_RUN_LIMITS.tailChars),
      ...(message ? { message } : {}),
    };
    if (status !== 'error') {
      const summary: TestRunSummary = {
        name: entry.state.command?.name ?? 'tests', status, startedAt: entry.state.startedAt ?? 0,
        durationMs: Math.max(0, (entry.state.finishedAt ?? 0) - (entry.state.startedAt ?? 0)),
        passed: report?.passed ?? null, failed: report?.failed ?? null,
      };
      const history = [summary, ...(this.histories.get(entry.state.owner) ?? [])].slice(0, TEST_RUN_LIMITS.history);
      this.histories.set(entry.state.owner, history);
      entry.state = { ...entry.state, history };
    }
    this.emit(entry.state);
  }

  private emit(state: TestRunState): void {
    // One listener failing must not stop the others or leave a run unfinished.
    for (const listener of this.listeners) {
      try { listener(state); } catch { /* a listener's own problem */ }
    }
  }
}
