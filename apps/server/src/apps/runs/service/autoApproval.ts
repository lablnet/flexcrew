/** Programs that only read. Anything else in a command makes it ask. */
const READ_ONLY = new Set(['ls', 'cat', 'head', 'tail', 'wc', 'grep', 'egrep', 'fgrep', 'pwd', 'echo', 'printf', 'date', 'whoami', 'uname', 'tree', 'stat', 'file', 'diff', 'sort', 'uniq', 'cut', 'tr', 'basename', 'dirname', 'true', 'test', 'which']);
/** `find` and `git` only when used in a way that cannot write or run something. */
const FIND_UNSAFE = /(^|\s)-(exec|execdir|ok|okdir|delete|fprint\w*|fls)\b/;
const GIT_READ_ONLY = new Set(['status', 'log', 'diff', 'show', 'branch', 'ls-files', 'rev-parse', 'blame']);
/** Anything that redirects, substitutes, backgrounds or starts another program inside the text. */
const UNREADABLE = /[`$<>\\\n&(){}]/;

/** True when every part of the command is a known reading command. Unknown syntax means "not sure", which means ask. */
export function isReadOnlyCommand(command: string): boolean {
  const text = command.trim();
  if (!text || text.length > 2000 || UNREADABLE.test(text.replace(/&&/g, ';'))) return false;
  return text.split(/&&|\|\||;|\|/).every((part) => {
    const words = part.trim().split(/\s+/);
    const program = words[0] ?? '';
    if (program === 'find') return !FIND_UNSAFE.test(part);
    if (program === 'git') return GIT_READ_ONLY.has(words[1] ?? '') && !words.some((w) => w.startsWith('--output') || w === '-o');
    if (program === 'sed') return !words.some((w) => w.startsWith('-i') || w.startsWith('--in-place'));
    return READ_ONLY.has(program);
  });
}

/**
 * Smart mode: decides whether a call that normally asks may run without asking.
 * File writes stay inside the user's own workspace and keep a backup trail, so they pass; sandbox commands pass
 * only when read-only; deleting, connector calls and removals always ask.
 */
export function mayRunWithoutAsking(tool: string, input: Record<string, unknown>): boolean {
  if (tool === 'write_file') return true;
  if (tool === 'run_command') return typeof input.command === 'string' && isReadOnlyCommand(input.command);
  return false;
}
