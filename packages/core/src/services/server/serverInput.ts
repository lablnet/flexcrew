/**
 * Checks for every value a Server tool puts on a command line. Each returns the clean value or throws
 * `ServerInputError` with a sentence the agent can act on. The values are quoted afterwards as well
 * (`shellQuote`); these checks exist so a name can never be read as an option (a leading `-`) and so
 * the agent gets a clear reason instead of a confusing error from the machine.
 */
import * as path from 'node:path';

export class ServerInputError extends Error {}

export const SERVER_INPUT_LIMITS = {
  pathChars: 1024,
  patternChars: 200,
  packages: 20,
  defaultLines: 200,
  maxLines: 2000,
} as const;

const CONTROL = /[\u0000-\u001f\u007f]/;
const UNIT = /^[A-Za-z0-9][A-Za-z0-9@._:\\-]{0,199}$/;
// Names as package managers write them, with an optional version (`nginx=1.24*`, `bookworm-backports/nginx`).
const PACKAGE = /^[A-Za-z0-9][A-Za-z0-9.+_:@=~*/-]{0,127}$/;
const RELATIVE_SINCE = /^\d{1,4} (?:second|minute|hour|day|week)s? ago$/;
const ISO_SINCE = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/;

function text(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new ServerInputError(`${what} is missing.`);
  return value.trim();
}

/** A systemd unit name such as `nginx`, `nginx.service` or `getty@tty1.service`. */
export function unitName(value: unknown): string {
  const unit = text(value, 'The service name');
  if (!UNIT.test(unit)) throw new ServerInputError(`"${unit.slice(0, 60)}" is not a service name. Use the unit name as systemctl lists it, for example nginx or nginx.service.`);
  return unit;
}

/** One package name, or a search term with the same characters. */
export function packageName(value: unknown): string {
  const name = text(value, 'The package name');
  if (!PACKAGE.test(name)) throw new ServerInputError(`"${name.slice(0, 60)}" is not a package name.`);
  return name;
}

/** One to `SERVER_INPUT_LIMITS.packages` package names, without repeats. */
export function packageNames(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new ServerInputError('Name at least one package.');
  if (value.length > SERVER_INPUT_LIMITS.packages) throw new ServerInputError(`Name at most ${SERVER_INPUT_LIMITS.packages} packages at a time.`);
  return [...new Set(value.map(packageName))];
}

/** An absolute, already normal path on the machine (no `..`, no `//`, no trailing `/`). */
export function absolutePath(value: unknown): string {
  const file = text(value, 'The path');
  if (!file.startsWith('/')) throw new ServerInputError('Give the full path on the machine, starting with /.');
  if (file.length > SERVER_INPUT_LIMITS.pathChars || CONTROL.test(file)) throw new ServerInputError('The path is too long or has a line break in it.');
  if (path.posix.normalize(file) !== file || file.split('/').includes('..') || (file.length > 1 && file.endsWith('/'))) {
    throw new ServerInputError('Give the path without "..", double slashes or a trailing slash.');
  }
  if (file === '/') throw new ServerInputError('Give a file, not the root of the machine.');
  return file;
}

/** A journald `--since` value: `today`, `yesterday`, `<n> <unit>s ago` or an ISO date and time. */
export function sinceValue(value: unknown): string {
  const since = text(value, 'The time');
  if (since === 'today' || since === 'yesterday' || RELATIVE_SINCE.test(since) || ISO_SINCE.test(since)) return since;
  throw new ServerInputError('Give the time as "today", "yesterday", "2 hours ago" or "2026-12-01 14:00".');
}

/** A pattern for `grep -E -i`: one line of up to 200 characters. */
export function grepPattern(value: unknown): string {
  const pattern = text(value, 'The pattern');
  if (!pattern || pattern.length > SERVER_INPUT_LIMITS.patternChars || CONTROL.test(pattern)) {
    throw new ServerInputError(`Give a pattern of 1 to ${SERVER_INPUT_LIMITS.patternChars} characters on one line.`);
  }
  return pattern;
}

/** How many lines to read: a whole number from 1 to the cap, or the default. */
export function lineCount(value: unknown, fallback: number = SERVER_INPUT_LIMITS.defaultLines, max: number = SERVER_INPUT_LIMITS.maxLines): number {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) throw new ServerInputError('The number of lines must be a whole number above 0.');
  return Math.min(value, max);
}
