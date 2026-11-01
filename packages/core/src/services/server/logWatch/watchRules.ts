/**
 * Log watches: what one is, the limits, and checking one from untrusted input (the agent's tool call
 * or the store on disk). A watch reads a systemd unit's journal or a log file on a saved machine at a
 * fixed interval and raises an alert when a new line contains one of its phrases. No model is used.
 *
 * Phrases are plain text matched without case, never regular expressions: they run on this computer
 * over every new line, and a badly written expression could stall the app.
 */
import { ServerInputError, absolutePath, unitName } from '../serverInput.js';
import { isSecretPath } from '../serverSecrets.js';

export const LOG_WATCH_LIMITS = {
  watches: 20,
  phrases: 10,
  phraseChars: 200,
  minMinutes: 5,
  maxMinutes: 1440,
  alerts: 50,
  alertLines: 20,
  lineChars: 500,
  /** New log text read per check; the rest of a burst is skipped and said so. */
  bytesPerCheck: 2_000_000,
} as const;

export type WatchSource = { unit: string } | { file: string };

/** Where the previous check stopped: a journald cursor, or a file's inode and size. */
export type WatchCursor = { kind: 'journal'; cursor: string } | { kind: 'file'; inode: string; size: number };

export interface LogWatch {
  /** `watch-` + 8 hex digits. */
  id: string;
  machineId: string;
  /** The machine's name when the watch was made, for lists and notifications. */
  machine: string;
  source: WatchSource;
  phrases: string[];
  everyMinutes: number;
  enabled: boolean;
  sudo: boolean;
  createdAt: string;
  cursor?: WatchCursor;
  /** The last check that worked: where a journal without a cursor starts reading again. */
  lastCheckedAt?: string;
  /** The last check, worked or not: when the next one is due. */
  lastAttemptAt?: string;
  /** Why the last check failed, in words; cleared by the next check that works. */
  lastError?: string;
}

export interface LogWatchAlert {
  /** `alert-` + 8 hex digits. */
  id: string;
  watchId: string;
  machine: string;
  /** What was watched, in words: `nginx` or `/var/log/app.log`. */
  source: string;
  at: string;
  /** How many new lines matched. */
  matches: number;
  /** The first matching lines, secrets masked, each cut to `lineChars`. */
  lines: string[];
  /** Set when more new text came in than one check reads. */
  skipped?: boolean;
  dismissed?: boolean;
}

const WATCH_ID = /^watch-[0-9a-f]{8}$/;
const ALERT_ID = /^alert-[0-9a-f]{8}$/;
const MACHINE_ID = /^conn-[0-9a-f]{8}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

export const isWatchId = (value: unknown): value is string => typeof value === 'string' && WATCH_ID.test(value);
export const isAlertId = (value: unknown): value is string => typeof value === 'string' && ALERT_ID.test(value);

/** The watched thing as people say it. */
export function sourceLabel(source: WatchSource): string {
  return 'unit' in source ? source.unit : source.file;
}

/** One phrase list from untrusted input: 1 to 10 single-line phrases, repeats dropped. */
export function watchPhrases(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new ServerInputError('Give at least one phrase to look for, for example "out of memory".');
  if (value.length > LOG_WATCH_LIMITS.phrases) throw new ServerInputError(`Give at most ${LOG_WATCH_LIMITS.phrases} phrases.`);
  const phrases = value.map(raw => {
    const phrase = typeof raw === 'string' ? raw.trim() : '';
    if (!phrase || phrase.length > LOG_WATCH_LIMITS.phraseChars || CONTROL.test(phrase)) {
      throw new ServerInputError(`Each phrase must be 1 to ${LOG_WATCH_LIMITS.phraseChars} characters on one line.`);
    }
    return phrase;
  });
  return [...new Set(phrases)];
}

/** The interval in minutes, kept within 5 minutes and a day. */
export function watchInterval(value: unknown): number {
  if (value === undefined || value === null) return 15;
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new ServerInputError('The interval must be a whole number of minutes.');
  if (value < LOG_WATCH_LIMITS.minMinutes || value > LOG_WATCH_LIMITS.maxMinutes) {
    throw new ServerInputError(`Check every ${LOG_WATCH_LIMITS.minMinutes} to ${LOG_WATCH_LIMITS.maxMinutes} minutes.`);
  }
  return value;
}

/** A unit or an absolute log file that is not a secret. */
export function watchSource(service: unknown, file: unknown): WatchSource {
  if ((service === undefined || service === '') === (file === undefined || file === '')) throw new ServerInputError('Give either service or file.');
  if (service !== undefined && service !== '') return { unit: unitName(service) };
  const path = absolutePath(file);
  if (isSecretPath(path)) throw new ServerInputError('That file holds secrets and cannot be watched.');
  return { file: path };
}

export interface NewWatchInput {
  service?: unknown;
  file?: unknown;
  phrases?: unknown;
  everyMinutes?: unknown;
  sudo?: unknown;
}

/** A new, enabled watch from the agent's input. Throws `ServerInputError` in words. */
export function newLogWatch(input: NewWatchInput, machine: { id: string; name: string }, id: string, now: Date): LogWatch {
  if (!MACHINE_ID.test(machine.id)) throw new ServerInputError('This chat is not connected to a saved machine.');
  if (!WATCH_ID.test(id)) throw new ServerInputError('Invalid watch id.');
  return {
    id,
    machineId: machine.id,
    machine: machine.name.slice(0, 60),
    source: watchSource(input.service, input.file),
    phrases: watchPhrases(input.phrases),
    everyMinutes: watchInterval(input.everyMinutes),
    enabled: true,
    sudo: input.sudo === true,
    createdAt: now.toISOString(),
  };
}

const isIso = (value: unknown): value is string => typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));

function readCursor(value: unknown): WatchCursor | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  if (raw.kind === 'journal' && typeof raw.cursor === 'string' && raw.cursor.length <= 500 && !CONTROL.test(raw.cursor)) return { kind: 'journal', cursor: raw.cursor };
  if (raw.kind === 'file' && typeof raw.inode === 'string' && /^\d{1,24}$/.test(raw.inode) && Number.isSafeInteger(raw.size) && (raw.size as number) >= 0) {
    return { kind: 'file', inode: raw.inode, size: raw.size as number };
  }
  return undefined;
}

/** A stored watch read back, or null when it no longer passes the rules (it is then dropped). */
export function parseStoredWatch(value: unknown): LogWatch | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  try {
    const source = raw.source as Record<string, unknown> | undefined;
    const watch: LogWatch = {
      ...newLogWatch(
        { service: source?.unit, file: source?.file, phrases: raw.phrases, everyMinutes: raw.everyMinutes, sudo: raw.sudo },
        { id: String(raw.machineId), name: typeof raw.machine === 'string' ? raw.machine : '' },
        String(raw.id),
        new Date(isIso(raw.createdAt) ? raw.createdAt : 0),
      ),
      enabled: raw.enabled !== false,
    };
    const cursor = readCursor(raw.cursor);
    if (cursor) watch.cursor = cursor;
    if (isIso(raw.lastCheckedAt)) watch.lastCheckedAt = raw.lastCheckedAt;
    if (isIso(raw.lastAttemptAt)) watch.lastAttemptAt = raw.lastAttemptAt;
    if (typeof raw.lastError === 'string') watch.lastError = raw.lastError.slice(0, 300);
    return watch;
  } catch {
    return null;
  }
}

/** A stored alert read back, or null. */
export function parseStoredAlert(value: unknown): LogWatchAlert | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (!isAlertId(raw.id) || !isWatchId(raw.watchId) || !isIso(raw.at) || !Array.isArray(raw.lines)) return null;
  if (typeof raw.machine !== 'string' || typeof raw.source !== 'string' || !Number.isSafeInteger(raw.matches)) return null;
  return {
    id: raw.id,
    watchId: raw.watchId,
    machine: raw.machine.slice(0, 60),
    source: raw.source.slice(0, 1024),
    at: raw.at,
    matches: raw.matches as number,
    lines: raw.lines.filter((line): line is string => typeof line === 'string').slice(0, LOG_WATCH_LIMITS.alertLines).map(line => line.slice(0, LOG_WATCH_LIMITS.lineChars)),
    ...(raw.skipped === true ? { skipped: true } : {}),
    ...(raw.dismissed === true ? { dismissed: true } : {}),
  };
}

/** Whether a watch should be checked now. A watch never checked is due at once. */
export function isDue(watch: LogWatch, now: Date): boolean {
  if (!watch.enabled) return false;
  const last = watch.lastAttemptAt ?? watch.lastCheckedAt;
  if (!last) return true;
  // Half a minute of slack: checks run on a one-minute tick, which would otherwise push each one a minute late.
  return now.getTime() - Date.parse(last) >= watch.everyMinutes * 60_000 - 30_000;
}
