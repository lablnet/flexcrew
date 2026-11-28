/**
 * Typing a command that starts another desktop agent (`flexcrew pilot run`):
 * such a command asks, and one that also turns the new agent's checks off is
 * refused. A command typed in pieces is checked again on Return.
 */

import { compilePattern, isSpaceChar, substitute } from '../../../../utils/regex/patternDialect.js';
import { LINE_BREAKS } from '../typedText.js';
import { BREAKS, CONTINUATION, normalizeForDeny } from './shellReadings.js';

// Earlier CLIs read `--yes` as --yes-live and `--no-c` as --no-confirm, so prefixes count.

/** Agent CLIs that start a desktop agent: FlexCrew's own (`flexcrew pilot run`). */
export const AGENT_PROGRAMS: readonly string[] = ['flexcrew'];
/** A command group that may stand before the agent subcommand (`flexcrew pilot run`). */
const AGENT_COMMAND_GROUPS: readonly string[] = ['pilot'];
/** What starts an agent once the program is named. */
const AGENT_SUBCOMMANDS: readonly string[] = ['run', 'serve', 'connect', 'mcp'];
/**
 * Package runners in front of the program: the reference's Python ones, and
 * Node's (FlexCrew ships on npm). Options of the runner may follow it
 * (`npx -y flexcrew ...`), so the command still starts at the runner.
 */
const AGENT_LAUNCHERS: readonly string[] = [
  'uvx',
  String.raw`pipx\s+run`,
  String.raw`uv\s+(?:tool\s+)?run`,
  'npx',
  'pnpx',
  'bunx',
  String.raw`(?:pnpm|yarn|bun)\s+(?:dlx|exec|x)`,
  String.raw`npm\s+exec`,
];

const PROGRAM = `(?:${AGENT_PROGRAMS.join('|')})`;

const AGENT = compilePattern(
  String.raw`(?:\A|(?<=[\s;&|(\`'"${BREAKS}]))
        (?:
            (?:[\w.~:%$-]*[\\/])*(?:python[\d.]*|py)(?:\.exe)?['"]?(?:\s+-[\w.]+)*
            \s+-m\s+${PROGRAM}(?:\.cli)?
          | (?:(?:${AGENT_LAUNCHERS.join('|')})(?:\s+-[\w=.-]+)*\s+)?
            (?:['"][^'"${BREAKS}]*[\\/]|(?:[\w.~:%$-]*[\\/])*)${PROGRAM}(?:-client)?(?:\.exe|\.cmd|\.js)?['"]?
        )
        \s+(?:(?:${AGENT_COMMAND_GROUPS.join('|')})\s+)?(?:${AGENT_SUBCOMMANDS.join('|')})\b`,
  { ignoreCase: true, verbose: true },
  'g',
);
// Skipped back over before a command start (with any whitespace).
const COMMAND_LEAD = new Set([' ', '\t', "'", '"', '(', '`']);
const COMMAND_END = compilePattern(String.raw`[;&|\`)${BREAKS}]`, {}, 'g');
// Separators inside quotes do not end the command; a line break does.
const QUOTED = compilePattern(String.raw`'[^'${BREAKS}]*'|"[^"${BREAKS}]*\"`, {}, 'g');
// --yes-live, --no-confirm and their prefixes; --confirmations off, --confirm yes.
const CHECKS_OFF = compilePattern(
  String.raw`(?<!\S)(?:--y[\w-]*|--no-c[\w-]*|--confirmations(?:\s+|=)['"]?off\b|--confirm(?:\s+|=)['"]?yes\b)`,
  { ignoreCase: true },
);

/**
 * Whether a shell starts a new command at `text[start]`: the start of the
 * text or of a line, or after ; & | $(, also opening a subshell or backtick
 * substitution there. Linear: one step back per skipped character.
 */
export function atCommandPosition(text: string, start: number): boolean {
  let j = start;
  while (j > 0 && (COMMAND_LEAD.has(text[j - 1]) || isSpaceChar(text[j - 1]))) j--;
  if (j === 0 || ';&|'.includes(text[j - 1]) || LINE_BREAKS.has(text[j - 1])) return true;
  if (text[j - 1] === '$' && text[j] === '(') return true;
  for (let k = j; k < start; k++) if (LINE_BREAKS.has(text[k])) return true;
  return false;
}

/**
 * 'deny' when the text runs a desktop agent (`flexcrew pilot run`)
 * with its checks off, 'confirm' when it runs one at all, else null.
 */
export function startsAgent(text: string): 'deny' | 'confirm' | null {
  let found: 'confirm' | null = null;
  for (const t of new Set([text, normalizeForDeny(text)].map((v) => v.replace(CONTINUATION, '')))) {
    const masked = substitute(QUOTED, t, (q) => q[0].replace(/[;&|`)]/g, ' '));
    for (const m of t.matchAll(AGENT)) {
      const after = m.index + m[0].length;
      COMMAND_END.lastIndex = after;
      const end = COMMAND_END.exec(masked);
      const args = t.slice(after, end ? end.index : t.length);
      if (atCommandPosition(t, m.index) && CHECKS_OFF.test(args)) return 'deny';
      found = 'confirm';
    }
  }
  return found;
}
