/**
 * Log watches and their alerts on disk: one JSON file (`$FLEXCREW_HOME/server-watches.json`), private
 * (0600) and replaced atomically. Every change is a synchronous read-change-write with nothing awaited
 * in between, so the agent's tool and the checks, which run in the same process, never overwrite each
 * other. Entries that no longer pass the rules are dropped on read.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomBytes } from 'node:crypto';
import { getFlexCrewHome } from '../../../paths/flexcrewPaths.js';
import { ServerInputError } from '../serverInput.js';
import {
  LOG_WATCH_LIMITS, parseStoredAlert, parseStoredWatch, type LogWatch, type LogWatchAlert,
} from './watchRules.js';

export interface WatchFile {
  watches: LogWatch[];
  alerts: LogWatchAlert[];
}

export const newWatchId = (): string => `watch-${randomBytes(4).toString('hex')}`;
export const newAlertId = (): string => `alert-${randomBytes(4).toString('hex')}`;

/** The store every part of the app shares: `$FLEXCREW_HOME/server-watches.json`. */
export const defaultLogWatchStore = (): LogWatchStore => new LogWatchStore(path.join(getFlexCrewHome(), 'server-watches.json'));

export class LogWatchStore {
  constructor(private readonly file: string) {}

  /**
   * The watches and alerts. A missing file is an empty list; a damaged file reads as empty and is
   * set aside on the next change (`damaged`); any other failure to read (a lock from a virus scanner,
   * say) throws, so a change can never overwrite the watches with an empty list.
   */
  read(): WatchFile {
    return this.load().data;
  }

  private load(): { data: WatchFile; damaged: boolean } {
    let text: string;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { data: { watches: [], alerts: [] }, damaged: false };
      throw new Error(`The log watches could not be read: ${(error as Error).message}`);
    }
    let raw: { watches?: unknown[]; alerts?: unknown[] };
    try {
      raw = JSON.parse(text) as { watches?: unknown[]; alerts?: unknown[] };
    } catch {
      return { data: { watches: [], alerts: [] }, damaged: true };
    }
    return {
      data: {
        watches: (Array.isArray(raw.watches) ? raw.watches : []).map(parseStoredWatch).filter((w): w is LogWatch => !!w).slice(0, LOG_WATCH_LIMITS.watches),
        alerts: (Array.isArray(raw.alerts) ? raw.alerts : []).map(parseStoredAlert).filter((a): a is LogWatchAlert => !!a).slice(-LOG_WATCH_LIMITS.alerts),
      },
      damaged: false,
    };
  }

  private write(data: WatchFile): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(temp, this.file);
  }

  /** Read, change and write in one synchronous step. */
  private change<T>(edit: (data: WatchFile) => T): T {
    const { data, damaged } = this.load();
    // A file that is not JSON any more is kept for the user to look at, not overwritten.
    if (damaged) fs.renameSync(this.file, `${this.file}.damaged-${Date.now()}`);
    const result = edit(data);
    data.alerts = data.alerts.slice(-LOG_WATCH_LIMITS.alerts);
    this.write(data);
    return result;
  }

  add(watch: LogWatch): void {
    this.change(data => {
      if (data.watches.length >= LOG_WATCH_LIMITS.watches) throw new ServerInputError(`There are already ${LOG_WATCH_LIMITS.watches} log watches. Remove one first.`);
      const same = data.watches.find(w => w.machineId === watch.machineId && JSON.stringify(w.source) === JSON.stringify(watch.source) && w.phrases.join('\n') === watch.phrases.join('\n'));
      if (same) throw new ServerInputError(`The same watch already exists (${same.id}).`);
      data.watches.push(watch);
    });
  }

  /** Changes one watch; returns false when it is gone. */
  update(id: string, patch: Partial<Pick<LogWatch, 'enabled' | 'cursor' | 'lastCheckedAt' | 'lastAttemptAt' | 'lastError'>>): boolean {
    return this.change(data => {
      const watch = data.watches.find(w => w.id === id);
      if (!watch) return false;
      Object.assign(watch, patch);
      // `undefined` in a patch clears the field.
      for (const key of Object.keys(patch) as Array<keyof typeof patch>) if (patch[key] === undefined) delete watch[key];
      return true;
    });
  }

  /** Removes a watch and its alerts; returns false when it was not there. */
  remove(id: string): boolean {
    return this.change(data => {
      const before = data.watches.length;
      data.watches = data.watches.filter(w => w.id !== id);
      data.alerts = data.alerts.filter(a => a.watchId !== id);
      return data.watches.length < before;
    });
  }

  addAlert(alert: LogWatchAlert): void {
    this.change(data => {
      if (data.watches.some(w => w.id === alert.watchId)) data.alerts.push(alert);
    });
  }

  dismissAlert(id: string): void {
    this.change(data => {
      const alert = data.alerts.find(a => a.id === id);
      if (alert) alert.dismissed = true;
    });
  }
}
