import * as path from 'node:path';

/**
 * The macOS (Seatbelt) profile for agent shell commands.
 *
 * It is deny-by-default: an operation is refused unless a rule below allows it. An allow-by-default
 * profile with a list of denials cannot be made safe, because every operation nobody thought of
 * stays open (launching an app through Launch Services, submitting a launchd job, renaming a parent
 * folder). Here those are refused simply because nothing allows them.
 *
 * What stays allowed is what ordinary development needs: running programs, reading and writing
 * files, the network, and looking at the processes inside the same sandbox. What is protected is
 * the private folders passed as `roots`. `network: false` removes networking and host Mach-service
 * access for private execution. Restricting general writes to a workspace is a separate decision.
 */

/** Operations every command may perform. */
const BASE_RULES = [
  '(allow process-exec)',
  '(allow process-fork)',
  // A command may see and signal only the processes that share its sandbox. Node needs this to set
  // `process.title`; without it npm, pnpm and yarn die with "Trace/BPT trap: 5".
  '(allow process-info* (target same-sandbox))',
  '(allow signal (target same-sandbox))',
  '(allow file-read*)',
  '(allow file-write*)',
  '(allow file-ioctl)',
  '(allow network*)',
  '(allow sysctl-read)',
  '(allow system-info)',
  '(allow system-socket)',
  '(allow ipc-posix-shm*)',
  '(allow ipc-posix-sem*)',
  '(allow mach-lookup)',
  '(allow pseudo-tty)',
  '(allow user-preference-read)',
] as const;

/**
 * Extra operations a windowed (Chromium/Electron) app needs to start: graphics and power devices,
 * and registering the ports its helper processes use to find each other.
 */
const GUI_RULES = ['(allow iokit-open*)', '(allow mach-register)'] as const;

/** Every parent folder of `target`, nearest first, without the filesystem root. */
function ancestors(target: string): string[] {
  const result: string[] = [];
  for (let current = path.dirname(target); current !== path.dirname(current); current = path.dirname(current)) {
    result.push(current);
  }
  return result;
}

/**
 * Build the profile text.
 *
 * Preconditions: `roots` are absolute paths. Postconditions: nothing under a root can be read or
 * written, and neither a root nor any of its parent folders can be renamed or removed (renaming a
 * parent would move the private files to a path the rules no longer match).
 */
export function buildSeatbeltProfile(options: { roots: readonly string[]; gui?: boolean; network?: boolean }): string {
  const quoted = (file: string) => JSON.stringify(file);
  const protectedPaths = options.roots.map((root) => `(subpath ${quoted(root)})`).join(' ');
  const parents = [...new Set(options.roots.flatMap(ancestors))].map((dir) => `(literal ${quoted(dir)})`).join(' ');
  return [
    '(version 1)',
    '(deny default)',
    ...BASE_RULES.filter(rule => options.network !== false || !['(allow network*)', '(allow system-socket)', '(allow mach-lookup)'].includes(rule)),
    ...(options.gui ? GUI_RULES : []),
    // Later rules win, so these denials override the broad file allowances above.
    ...(protectedPaths ? [`(deny file-read* file-write* ${protectedPaths})`] : []),
    ...(parents ? [`(deny file-write-unlink ${parents})`] : []),
  ].join('');
}
