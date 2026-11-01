/**
 * Runs the log watches that are due, one at a time. The host calls `runDue` on a timer; the machine,
 * the clock, the ids and the notification come in through `LogWatchRunnerDeps`, so tests need no
 * network and no timers. A check that fails keeps the cursor and records why, so nothing is missed
 * or alerted twice when the machine is reachable again.
 */
import { withSudo } from '../serverCommands.js';
import { describeFailure, SERVER_TIMEOUTS, type ServerShell } from '../serverShell.js';
import { cursorLost, matchLines, readCheck, watchCheckLine } from './watchCheck.js';
import { isDue, sourceLabel, type LogWatch, type LogWatchAlert } from './watchRules.js';
import type { LogWatchStore } from './watchStore.js';

export interface LogWatchRunnerDeps {
  store: LogWatchStore;
  /** The shell for a saved machine, or an error in words when it is no longer saved. */
  shellFor(machineId: string): Promise<ServerShell>;
  now(): Date;
  newAlertId(): string;
  /** Told about each new alert (the desktop shows a notification). */
  onAlert(alert: LogWatchAlert): void;
  /** Told after a round of checks changed anything, so open lists can refresh. */
  onChanged(): void;
}

export class LogWatchRunner {
  private running = false;
  /** Watches asked to be checked at once (resumed) while a round was running: checked right after it. */
  private readonly forced = new Set<string>();

  constructor(private readonly deps: LogWatchRunnerDeps) {}

  /**
   * Check every due watch, and the enabled ones in `now` whatever their time (a watch just resumed).
   * A call while a round is still running does nothing.
   */
  async runDue(now: ReadonlySet<string> = new Set()): Promise<void> {
    for (const id of now) this.forced.add(id);
    if (this.running) return;
    this.running = true;
    try {
      let checked = 0;
      // Another round when a watch was resumed during this one.
      for (let round = 0; round < 2 && (round === 0 || this.forced.size); round += 1) {
        const forced = new Set(this.forced);
        this.forced.clear();
        const due = this.deps.store.read().watches.filter(watch => isDue(watch, this.deps.now()) || (watch.enabled && forced.has(watch.id)));
        for (const watch of due) await this.check(watch);
        checked += due.length;
      }
      if (checked) this.deps.onChanged();
    } finally {
      this.running = false;
    }
  }

  private async check(watch: LogWatch): Promise<void> {
    const { store } = this.deps;
    const checkedAt = this.deps.now().toISOString();
    let shell: ServerShell;
    try {
      shell = await this.deps.shellFor(watch.machineId);
    } catch (error) {
      store.update(watch.id, { lastAttemptAt: checkedAt, lastError: error instanceof Error ? error.message : String(error) });
      return;
    }
    const result = await shell.run(withSudo(watchCheckLine(watch), watch.sudo), { timeoutMs: SERVER_TIMEOUTS.readMs });
    if (result.code !== 0) {
      // A vacuumed journal no longer has the saved cursor: start over from its end, quietly.
      if ('unit' in watch.source && watch.cursor && cursorLost(result.stderr)) {
        store.update(watch.id, { cursor: undefined, lastCheckedAt: undefined, lastAttemptAt: undefined, lastError: 'The journal was cleaned up since the last check; watching again from now.' });
        return;
      }
      // A failed check keeps where the last good one stopped, so nothing written meanwhile is skipped.
      store.update(watch.id, { lastAttemptAt: checkedAt, lastError: describeFailure(result, shell.machine) ?? `The check ended with exit code ${result.code}.` });
      return;
    }
    const reading = readCheck(watch, result.stdout);
    if (!reading) {
      store.update(watch.id, { lastAttemptAt: checkedAt, lastError: 'The machine answered in a form FlexCrew could not read; the check will be tried again.' });
      return;
    }
    // The cursor moves first: an alert is about lines that will not be read again.
    if (!store.update(watch.id, { cursor: reading.cursor, lastCheckedAt: checkedAt, lastAttemptAt: checkedAt, lastError: undefined })) return;
    // Paused or removed while this check ran: the cursor moved, but the user asked for no more alerts.
    if (!store.read().watches.find(entry => entry.id === watch.id)?.enabled) return;
    const found = matchLines(reading.lines, watch.phrases);
    if (found.matches === 0) return;
    const alert: LogWatchAlert = {
      id: this.deps.newAlertId(),
      watchId: watch.id,
      machine: watch.machine,
      source: sourceLabel(watch.source),
      at: checkedAt,
      matches: found.matches,
      lines: found.lines,
      ...(reading.skipped ? { skipped: true } : {}),
    };
    store.addAlert(alert);
    this.deps.onAlert(alert);
  }
}
