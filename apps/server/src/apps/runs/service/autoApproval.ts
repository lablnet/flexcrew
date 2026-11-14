/** Programs that only read. Anything else in a command makes it ask. */
const READ_ONLY = new Set(['ls', 'cat', 'head', 'tail', 'wc', 'grep', 'egrep', 'fgrep', 'pwd', 'echo', 'printf', 'date', 'whoami', 'uname', 'stat', 'file', 'diff', 'cut', 'tr', 'basename', 'dirname', 'true', 'test', 'which']);
/** `find` and `git` only when used in a way that cannot write or run something. */
const FIND_UNSAFE = /(^|\s)-(exec|execdir|ok|okdir|delete|fprint\w*|fls)\b/;
const GIT_READ_ONLY = new Set(['status', 'log', 'diff', 'show', 'branch', 'ls-files', 'rev-parse', 'blame']);
/** Programs that read only when used in a particular way; each has its own check below. */
const GIT_BRANCH_LIST_FLAGS = new Set(['-a', '-r', '-v', '-vv', '--all', '--remotes', '--verbose', '--list', '--show-current']);
/** An option cluster like `-ro` (a short option that writes, here `o`, hidden inside a cluster). */
const clusterHas = (word: string, letter: string): boolean => /^-[a-zA-Z]/.test(word) && !word.startsWith('--') && word.includes(letter);
/** sed commands that write or run something: `w`/`W` (write), `e` (run), `r`/`R` (read a named file), also as `s///` flags. */
const SED_UNSAFE_SCRIPT = /(^|[;{}\s\d,$!])[wWerR]|\/[0-9gpiImM]*[we]/;

function sedIsReadOnly(words: string[]): boolean {
  const args = words.slice(1);
  // Flags: only quiet/extended/separate style; `-i` (also inside a cluster), `-e`, `-f` and long options all ask.
  if (args.some((w) => w.startsWith('-') && !/^-[nEsrz]+$/.test(w))) return false;
  const script = args.filter((w) => !w.startsWith('-'))[0] ?? '';
  return !SED_UNSAFE_SCRIPT.test(script);
}

/** Per-program checks for programs that only read in some forms. */
const PROGRAM_CHECKS: Record<string, (words: string[]) => boolean> = {
  sort: (w) => !w.some((x) => x === '--output' || x.startsWith('--o') || x.startsWith('--compress') || clusterHas(x, 'o')),
  uniq: (w) => w.slice(1).filter((x) => !x.startsWith('-')).length <= 1,
  tree: (w) => !w.some((x) => x.startsWith('--o') || clusterHas(x, 'o')),
  sed: sedIsReadOnly,
};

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
    if (program === 'git') {
      if (!GIT_READ_ONLY.has(words[1] ?? '') || words.some((w) => w.startsWith('--output') || w === '-o')) return false;
      // `git branch <name>`, `-D`, `-m` create, delete or rename: only list forms pass.
      return words[1] !== 'branch' || words.slice(2).every((w) => GIT_BRANCH_LIST_FLAGS.has(w));
    }
    const check = PROGRAM_CHECKS[program];
    if (check) return check(words);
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
