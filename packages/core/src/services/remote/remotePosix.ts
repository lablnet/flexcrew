/**
 * The POSIX command lines both remote file layers send to a machine (`RemoteIo` for the tools that read
 * and write the chat's folder, `remoteRepoAccess` for Git, worktrees and the panes), so the two cannot
 * disagree about how a real path, a file size or an atomic write behave. Every value is passed in
 * already quoted with `shellQuote`.
 */
import * as path from 'node:path';

/** The command that prints the real path of an existing file or folder (nothing, exit 1, when it does not exist). */
export function realpathLine(quotedFile: string): string {
  // GNU `readlink -f` succeeds for a path whose last part does not exist; a real path must exist, as on macOS.
  return `[ -e ${quotedFile} ] && { readlink -f -- ${quotedFile} 2>/dev/null || realpath -- ${quotedFile} 2>/dev/null; }`;
}

/**
 * Write standard input to `file` through a temporary file next to it and rename it over the target, so a
 * dropped connection leaves the old file. The temporary file is created private (0600): a file that
 * existed keeps the mode it had (GNU `stat`, then the BSD one), a new file gets 644.
 */
export function atomicWriteLine(quotedFile: string, quotedDirectory: string): string {
  return `t=$(mktemp ${quotedDirectory}/.flexcrew-XXXXXX) && cat > "$t" && ` +
    `{ if [ -f ${quotedFile} ]; then m=$(stat -c %a -- ${quotedFile} 2>/dev/null || stat -f %Lp -- ${quotedFile} 2>/dev/null); [ -n "$m" ] && chmod "$m" "$t"; else chmod 644 "$t"; fi; true; } && ` +
    `mv -f -- "$t" ${quotedFile} || { rm -f -- "$t"; exit 5; }`;
}

/**
 * The command that prints the size of a regular file from its metadata (GNU `stat`, then the BSD one) and
 * fails for anything else: a pipe or a device would make `wc -c` wait for ever, and a large file would be read just to be measured.
 */
export function fileSizeLine(quotedFile: string): string {
  return `[ -f ${quotedFile} ] && { stat -c %s -- ${quotedFile} 2>/dev/null || stat -f %z -- ${quotedFile} 2>/dev/null; }`;
}

/** The directory part of a remote path (always `/`-separated). */
export const remoteDirname = (file: string): string => path.posix.dirname(file);

/** The words for a failure of the connection itself (ssh exits 255), or null when the command simply failed. */
export function transportProblem(result: { code: number | null; stderr: string }): string | null {
  if (result.code === 255 && /ssh|connect|resolve|refused|timed out|denied/i.test(result.stderr)) {
    return `The remote machine could not be reached: ${result.stderr.trim().split('\n').slice(-1)[0]?.slice(0, 200) ?? 'unknown error'}`;
  }
  return null;
}
