/**
 * The exact command lines the Server tools send to a machine. Pure: every builder takes values that
 * passed `serverInput.ts` and quotes them again with `shellQuote`, so nothing the agent writes can end
 * up as shell syntax. The lines use plain POSIX `sh` plus the usual Linux tools; where a tool may be
 * missing (busybox, minimal images) the line falls back or says so instead of failing silently.
 */
import * as path from 'node:path';
import { shellQuote } from '../../utils/shellQuote.js';
import { fileSizeLine } from '../remote/remotePosix.js';
import { DETECT_PACKAGE_MANAGER_LINE } from './packageManagers.js';

/** Largest file `server_read_file` reads and `server_write_file` writes. */
export const SERVER_FILE_LIMIT_BYTES = 256 * 1024;

/** How far back `server_logs` looks when it searches a pattern without a time: enough for a busy day, bounded. */
const PATTERN_SCAN_LINES = 50_000;

/** Exit code a line uses when the machine has no systemd, so the tool can say so in words. */
export const NO_SYSTEMD_EXIT = 64;
const NEEDS_SYSTEMD = `command -v systemctl >/dev/null 2>&1 || { echo 'This machine does not use systemd.' >&2; exit ${NO_SYSTEMD_EXIT}; }`;

/** Run a whole line as root without ever prompting: `sudo -n` fails at once when a password is needed. */
export function withSudo(line: string, sudo: boolean): string {
  return sudo ? `sudo -n sh -c ${shellQuote(line)}` : line;
}

/** Sections of `server_overview`, in the order they are printed. */
export const OVERVIEW_SECTIONS = ['os', 'kernel', 'user', 'uptime', 'load', 'memory', 'disk', 'init', 'packages', 'failed', 'ports'] as const;
export type OverviewSection = (typeof OVERVIEW_SECTIONS)[number];

/** One command that prints every overview section under a `### <name>` heading. Nothing in it changes the machine. */
export function overviewLine(): string {
  const parts: Record<OverviewSection, string> = {
    os: 'cat /etc/os-release 2>/dev/null',
    kernel: 'uname -srm',
    user: 'id -un',
    uptime: 'cat /proc/uptime 2>/dev/null',
    load: 'cat /proc/loadavg 2>/dev/null',
    memory: "grep -E '^(MemTotal|MemAvailable|SwapTotal|SwapFree):' /proc/meminfo 2>/dev/null",
    // The type column where df has it (busybox does not).
    disk: '(df -P -k -T 2>/dev/null || df -P -k 2>/dev/null)',
    init: 'ps -o comm= -p 1 2>/dev/null || cat /proc/1/comm 2>/dev/null',
    packages: `(${DETECT_PACKAGE_MANAGER_LINE})`,
    failed: 'systemctl --failed --no-legend --plain 2>/dev/null | head -n 30',
    ports: '(ss -H -tulnp 2>/dev/null || netstat -tuln 2>/dev/null) | head -n 60',
  };
  return OVERVIEW_SECTIONS.map(section => `echo '### ${section}'; ${parts[section]}`).join('; ') + '; true';
}

export type LogSource = { unit: string } | { file: string };

export interface LogsRequest {
  source: LogSource;
  lines: number;
  since?: string;
  pattern?: string;
}

/** Recent lines of a systemd unit (journald) or of a log file, newest last, optionally only those matching `pattern`. */
export function logsLine({ source, lines, since, pattern }: LogsRequest): string {
  const match = pattern ? ` | grep -E -i -e ${shellQuote(pattern)}` : '';
  if ('unit' in source) {
    const window = since ? ` --since ${shellQuote(since)}` : '';
    const head = `command -v journalctl >/dev/null 2>&1 || { echo 'This machine has no journald (journalctl).' >&2; exit ${NO_SYSTEMD_EXIT}; }; `;
    // With a pattern, the last lines are taken after filtering, from a bounded window of the journal.
    return pattern
      ? `${head}journalctl -u ${shellQuote(source.unit)} --no-pager -o short-iso -n ${since ? 'all' : PATTERN_SCAN_LINES}${window}${match} | tail -n ${lines}`
      : `${head}journalctl -u ${shellQuote(source.unit)} --no-pager -o short-iso -n ${lines}${window}`;
  }
  const file = shellQuote(source.file);
  const check = `[ -f ${file} ] || { echo 'There is no file at that path.' >&2; exit 2; }; `;
  return pattern ? `${check}tail -n ${PATTERN_SCAN_LINES} -- ${file}${match} | tail -n ${lines}` : `${check}tail -n ${lines} -- ${file}`;
}

export interface ProcessesRequest {
  sort: 'cpu' | 'memory';
  limit: number;
  filter?: string;
  ports: boolean;
}

/** The busiest processes (header kept when filtering) and, when asked, the listening ports. */
export function processesLine({ sort, limit, filter, ports }: ProcessesRequest): string {
  const key = sort === 'cpu' ? '-%cpu' : '-rss';
  // busybox ps has neither -o with these columns nor --sort; plain ps is the honest fallback there.
  const list = `{ ps -eo pid,user,%cpu,%mem,rss,etime,args --sort=${key} 2>/dev/null || ps; }`;
  const body = filter
    ? `${list} | { IFS= read -r h; printf '%s\\n' "$h"; grep -i -F -e ${shellQuote(filter)}; } | head -n ${limit + 1}`
    : `${list} | head -n ${limit + 1}`;
  return ports ? `${body}; echo '### ports'; (ss -H -tulnp 2>/dev/null || netstat -tuln 2>/dev/null) | head -n 60; true` : body;
}

export const SERVICE_ACTIONS = ['status', 'start', 'stop', 'restart', 'reload', 'enable', 'disable'] as const;
export type ServiceAction = (typeof SERVICE_ACTIONS)[number];

/** `status` shows the unit and its last lines; any other action runs and then reports the unit's state. */
export function serviceLine(action: ServiceAction, unit: string): string {
  const u = shellQuote(unit);
  const state = `echo '### state'; systemctl is-active -- ${u}; systemctl is-enabled -- ${u} 2>/dev/null`;
  if (action === 'status') return `${NEEDS_SYSTEMD}; systemctl status --no-pager -l -n 20 -- ${u}; ${state}; true`;
  return `${NEEDS_SYSTEMD}; systemctl ${action} -- ${u}; c=$?; ${state}; exit $c`;
}

/** Prints a regular file of at most `SERVER_FILE_LIMIT_BYTES`; exit 2 when it is not a file, 3 when it is too large. */
export function readFileLine(file: string): string {
  const f = shellQuote(file);
  return `s=$(${fileSizeLine(f)}) || { echo 'There is no regular file at that path.' >&2; exit 2; }; ` +
    `[ "$s" -le ${SERVER_FILE_LIMIT_BYTES} ] || { echo "The file is $s bytes, more than ${SERVER_FILE_LIMIT_BYTES}." >&2; exit 3; }; cat -- ${f}`;
}

/** Whether something exists at the path: prints `file`, `other` or `none`. */
export function pathKindLine(file: string): string {
  const f = shellQuote(file);
  return `if [ -f ${f} ]; then echo file; elif [ -e ${f} ]; then echo other; else echo none; fi`;
}

/** The folder in the user's home on the machine where `server_write_file` keeps previous versions. */
export const BACKUP_FOLDER = '.flexcrew-backups';

/**
 * Where `server_write_file` keeps the previous version: in `~/.flexcrew-backups/`, never beside the
 * file, because services load whole folders (nginx `sites-enabled/*`, `logrotate.d/*`) and would read
 * a backup there as a second config. The name is the file's path with `/` as `%`, then the time.
 */
export function backupPath(file: string, now: Date, home: string): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
  return `${home}/${BACKUP_FOLDER}/${file.slice(1).replace(/\//g, '%')}.${stamp}`;
}

/**
 * Copy the existing file to `backup` (mode, owner and times kept), then write standard input through
 * a temporary file in the same folder and rename it over the target, so a dropped connection leaves
 * the old file. The folder must already exist.
 *
 * Unlike the project-folder write (`atomicWriteLine`), the temporary file starts as a `cp -p` copy of
 * the old one: a config file written with sudo keeps its owner (say `www-data`) as well as its mode,
 * where a fresh file would belong to root. A new file gets mode 644.
 */
export function writeFileLine(file: string, backup: string | null): string {
  const f = shellQuote(file);
  const dir = shellQuote(path.posix.dirname(file));
  const backups = backup ? shellQuote(path.posix.dirname(backup)) : '';
  // Under sudo the folder and the copy would belong to root, in the user's own home where they could
  // not open them: they are given to the user sudo ran for (`SUDO_UID`). The copy keeps its mode.
  const keep = backup
    ? `{ (umask 077 && mkdir -p -- ${backups}) && cp -p -- ${f} ${shellQuote(backup)} && ` +
      `{ [ -z "$SUDO_UID" ] || chown -- "$SUDO_UID:$SUDO_GID" ${backups} ${shellQuote(backup)}; }; } || ` +
      `{ echo 'Could not keep a backup of the file, so nothing was written.' >&2; exit 6; }; `
    : '';
  const write = `t=$(mktemp ${dir}/.flexcrew-XXXXXX) && { if [ -f ${f} ]; then cp -p -- ${f} "$t"; else chmod 644 "$t"; fi; } && ` +
    `cat > "$t" && mv -f -- "$t" ${f} || { rm -f -- "$t"; exit 5; }`;
  return `[ -d ${dir} ] || { echo 'The folder does not exist on the machine.' >&2; exit 2; }; ${keep}${write}`;
}
