/**
 * The arguments of the `flexcrew pilot` command that ships inside the desktop app (run by the app's
 * own Electron binary as Node, so nothing else needs installing). Pure: the same commands and
 * options as the full command line's `flexcrew pilot`, read without a parsing library.
 */

export type PilotInvocation =
  | { kind: 'run'; task: string; mode?: string; app?: string; follow: boolean; json: boolean }
  | { kind: 'status'; id?: string; json: boolean }
  | { kind: 'stop' }
  | { kind: 'mcp' }
  | { kind: 'help' }
  | { kind: 'error'; message: string };

export const PILOT_USAGE = [
  'Usage: flexcrew pilot [run] "<task>" [--mode background|guide|dry-run] [--app <name>] [--no-wait] [--json]',
  '       flexcrew pilot status [id] [--json]',
  '       flexcrew pilot stop',
  '       flexcrew pilot mcp        Serve Flex Pilot to an AI agent over MCP (stdio)',
  '',
  'FlexCrew must be open, with "Let other programs use Flex Pilot" on in Settings › Flex Pilot.',
].join('\n');

/** Options that take a value. */
const VALUE_OPTIONS = new Set(['--mode', '--app']);
const FLAGS = new Set(['--no-wait', '--json']);

/** Read `argv` (the words after the program). */
export function parsePilotArgs(argv: readonly string[]): PilotInvocation {
  const words: string[] = [];
  const values: Record<string, string> = {};
  const flags = new Set<string>();
  /** Words after `--`: always the task, never a command or an option. */
  let literal: string[] | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--help' || arg === '-h') return { kind: 'help' };
    if (arg === '--') {
      literal = argv.slice(i + 1);
      break;
    }
    if (arg.startsWith('--')) {
      const [name, inline] = arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, undefined];
      if (VALUE_OPTIONS.has(name!)) {
        const value = inline ?? argv[++i];
        if (value === undefined || value === '') return { kind: 'error', message: `${name} needs a value` };
        values[name!] = value;
      } else if (FLAGS.has(name!) && inline === undefined) {
        flags.add(name!);
      } else {
        return { kind: 'error', message: `unknown option ${name}` };
      }
      continue;
    }
    words.push(arg);
  }
  const json = flags.has('--json');
  const options = { ...(values['--mode'] ? { mode: values['--mode'] } : {}), ...(values['--app'] ? { app: values['--app'] } : {}) };
  if (literal) {
    if (words.length > 1 || (words.length === 1 && words[0] !== 'run')) return { kind: 'error', message: 'put the whole task after --' };
    const task = literal.join(' ').trim();
    return task ? { kind: 'run', task, ...options, follow: !flags.has('--no-wait'), json } : { kind: 'error', message: 'say what Flex Pilot should do' };
  }
  const [first, ...rest] = words;
  switch (first) {
    case undefined:
      return { kind: 'help' };
    case 'help':
      return { kind: 'help' };
    case 'stop':
      return rest.length || Object.keys(values).length || flags.size ? { kind: 'error', message: 'stop takes nothing else' } : { kind: 'stop' };
    case 'mcp':
      return rest.length || Object.keys(values).length || flags.size ? { kind: 'error', message: 'mcp takes nothing else' } : { kind: 'mcp' };
    case 'status':
      if (rest.length > 1 || Object.keys(values).length || flags.has('--no-wait')) return { kind: 'error', message: 'status takes at most a task id and --json' };
      return { kind: 'status', ...(rest[0] ? { id: rest[0] } : {}), json };
    default: {
      const task = (first === 'run' ? rest : words).join(' ').trim();
      if (!task) return { kind: 'error', message: 'say what Flex Pilot should do' };
      return { kind: 'run', task, ...options, follow: !flags.has('--no-wait'), json };
    }
  }
}
