/**
 * One check of a log watch, as pure parts: the command that reads only what is new since the cursor,
 * reading its output back, and matching the new lines. The first check of a watch only sets the
 * cursor, so a new watch never alerts about old lines. A rotated or truncated file is read again
 * from its start; a journald cursor that no longer exists starts over from the end of the journal.
 */
import { shellQuote } from '../../../utils/shellQuote.js';
import { NO_SYSTEMD_EXIT } from '../serverCommands.js';
import { maskSecrets } from '../serverSecrets.js';
import { LOG_WATCH_LIMITS, type LogWatch, type WatchCursor } from './watchRules.js';

const CURSOR_LINE = /^-- cursor: (.+)$/;
const FILE_HEADER = /^### (\d+) (\d+)$/;

/** The line one check sends to the machine. */
export function watchCheckLine(watch: LogWatch): string {
  const max = LOG_WATCH_LIMITS.bytesPerCheck;
  if ('unit' in watch.source) {
    const unit = shellQuote(watch.source.unit);
    const base = `command -v journalctl >/dev/null 2>&1 || { echo 'This machine has no journald (journalctl).' >&2; exit ${NO_SYSTEMD_EXIT}; }; journalctl -u ${unit} --no-pager -o short-iso --show-cursor`;
    const cursor = watch.cursor?.kind === 'journal' ? watch.cursor.cursor : null;
    // `tail -c` keeps the end, where journalctl prints the cursor of the last entry shown.
    // journalctl runs first on its own, so its exit code (a cursor the journal no longer has, no
    // permission) is the check's, not that of the `tail` it is piped into.
    const run = (args: string) => `out=$(${base} ${args}) || exit $?; printf '%s\\n' "$out" | tail -c ${max}`;
    if (cursor) return run(`--after-cursor ${shellQuote(cursor)}`);
    // Checked before but the journal had no entry to take a cursor from: everything since then.
    if (watch.lastCheckedAt) return run(`--since @${Math.floor(Date.parse(watch.lastCheckedAt) / 1000)}`);
    // First check: the newest entry only, to learn where the journal ends now.
    return `${base} -n 1`;
  }
  const file = shellQuote(watch.source.file);
  const previous = watch.cursor?.kind === 'file' ? watch.cursor : null;
  const header = `[ -f ${file} ] || { echo 'The log file is not there any more.' >&2; exit 2; }; ` +
    `set -- $(stat -c '%i %s' -- ${file} 2>/dev/null || stat -f '%i %z' -- ${file} 2>/dev/null); ` +
    `[ -n "$2" ] || { echo 'Could not read the size of the log file.' >&2; exit 3; }; echo "### $1 $2"; `;
  if (!previous) return `${header}true`;
  // Same file and not shorter: only the bytes added since, up to the size seen now (lines written
  // meanwhile belong to the next check). Otherwise it was rotated or truncated: from its start.
  return `${header}if [ "$1" = ${shellQuote(previous.inode)} ] && [ "$2" -ge ${previous.size} ]; then ` +
    `n=$(( $2 - ${previous.size} )); [ "$n" -gt ${max} ] && n=${max}; tail -c +${previous.size + 1} -- ${file} | head -c "$n"; ` +
    `else n=$2; [ "$n" -gt ${max} ] && n=${max}; head -c "$n" -- ${file}; fi`;
}

export interface CheckReading {
  /** New lines since the last check (empty on a first check). */
  lines: string[];
  /** Where the next check starts; undefined while a journal has had no entry at all. */
  cursor?: WatchCursor;
  /** More was new than one check reads. */
  skipped: boolean;
}

/**
 * Read a successful check's output. Returns null when the output does not have the expected shape
 * (the cursor then stays where it was).
 */
export function readCheck(watch: LogWatch, output: string): CheckReading | null {
  const text = output.replace(/\r\n/g, '\n');
  if ('unit' in watch.source) {
    const lines = text.split('\n').filter(line => line.length > 0);
    const last = lines.length ? CURSOR_LINE.exec(lines[lines.length - 1]!) : null;
    // journalctl's own notes ("-- No entries --", "-- Boot ... --") start with "-- "; they are not log lines.
    const entries = lines.filter(line => !line.startsWith('-- '));
    // Nothing new prints no cursor: the previous one still holds.
    const cursor: WatchCursor | undefined = last ? { kind: 'journal', cursor: last[1]! } : watch.cursor;
    const first = !watch.cursor && !watch.lastCheckedAt;
    return { lines: first ? [] : entries, cursor, skipped: Buffer.byteLength(text, 'utf8') >= LOG_WATCH_LIMITS.bytesPerCheck };
  }
  const newline = text.indexOf('\n');
  const head = FILE_HEADER.exec(newline < 0 ? text : text.slice(0, newline));
  if (!head) return null;
  const cursor: WatchCursor = { kind: 'file', inode: head[1]!, size: Number(head[2]) };
  if (!Number.isSafeInteger(cursor.size)) return null;
  if (watch.cursor?.kind !== 'file') return { lines: [], cursor, skipped: false };
  const body = newline < 0 ? '' : text.slice(newline + 1);
  return {
    lines: body.split('\n').filter(line => line.length > 0),
    cursor,
    skipped: Buffer.byteLength(body, 'utf8') >= LOG_WATCH_LIMITS.bytesPerCheck,
  };
}

/** The new lines that contain one of the phrases (without case), masked and cut, the first `alertLines` of them, and how many matched. */
export function matchLines(lines: readonly string[], phrases: readonly string[]): { matches: number; lines: string[] } {
  const wanted = phrases.map(phrase => phrase.toLowerCase());
  const hits = lines.filter(line => {
    const lower = line.toLowerCase();
    return wanted.some(phrase => lower.includes(phrase));
  });
  return {
    matches: hits.length,
    lines: hits.slice(0, LOG_WATCH_LIMITS.alertLines).map(line => maskSecrets(line).slice(0, LOG_WATCH_LIMITS.lineChars)),
  };
}

/** Whether a failed journald check means the saved cursor is gone (the journal was vacuumed), so it should start over. */
export function cursorLost(stderr: string): boolean {
  return /failed to (seek|get) .*cursor|cursor.*invalid|invalid cursor/i.test(stderr);
}
