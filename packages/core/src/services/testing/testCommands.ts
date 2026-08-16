import { shellQuote } from '../../utils/shellQuote.js';
/**
 * Which test commands a project offers: the ones written in `launch.json` first, then the
 * `test*` / `e2e*` scripts of its package.json (named by script, run through its package manager).
 * Pure over what it is given except for the two readers it calls; choosing never runs anything,
 * the `shell` approval still shows the exact line.
 */
import { buildPackageScriptCommand, defaultTestCommand, readPackageScripts } from '../../utils/projectRunner.js';
import { readTestCommands, type LaunchTestCommand } from '../preview/launchConfig.js';

export interface OfferedTestCommand extends LaunchTestCommand {
  source: 'launch.json' | 'package.json' | 'detected';
}

/** Script names that run tests; `test:watch` and the like are left out because they never finish. */
const TEST_SCRIPT = /^(?:test|e2e|spec)(?:[:-].*)?$/;
const NEVER_ENDS = /(?:^|[:-])(?:watch|ui|dev|debug)(?:$|[:-])/;

export function availableTestCommands(root: string): OfferedTestCommand[] {
  const offered: OfferedTestCommand[] = readTestCommands(root).map(test => ({ ...test, source: 'launch.json' as const }));
  const taken = new Set(offered.map(test => test.name.toLowerCase()));
  const pkg = readPackageScripts(root);
  if (pkg) {
    for (const script of Object.keys(pkg.scripts)) {
      if (!TEST_SCRIPT.test(script) || NEVER_ENDS.test(script) || taken.has(script.toLowerCase())) continue;
      offered.push({ name: script, command: buildPackageScriptCommand(pkg.manager, script), source: 'package.json' });
      taken.add(script.toLowerCase());
    }
  }
  if (offered.length === 0) {
    const detected = defaultTestCommand(root);
    if (detected) offered.push({ name: 'tests', command: detected, source: 'detected' });
  }
  return offered;
}

export type TestChoice = { ok: true; command: OfferedTestCommand } | { ok: false; reason: string };

/** The command for `name`; without a name the first offered one (launch.json, then `test`). */
export function chooseTestCommand(offered: OfferedTestCommand[], name?: string): TestChoice {
  if (offered.length === 0) return { ok: false, reason: 'No test command detected. Add a "test" script to package.json, a "tests" entry to .flexcrew/launch.json, or use run_shell.' };
  if (!name) {
    const plain = offered.find(test => test.source === 'launch.json') ?? offered.find(test => test.name === 'test') ?? offered[0]!;
    return { ok: true, command: plain };
  }
  const found = offered.find(test => test.name.toLowerCase() === name.toLowerCase());
  return found ? { ok: true, command: found } : { ok: false, reason: `No test named "${name}". Known: ${offered.map(test => test.name).join(', ')}.` };
}

/**
 * The command that runs only `failure` again, when the runner is one we know how to narrow:
 * Vitest and Jest (`-t`, through `--` for package scripts), pytest (`-k`), Go (`-run`), Cargo
 * (the name) and Mocha (`--grep`). The name is quoted for the shell; null means "run them all".
 */
export function singleTestCommand(command: string, failure: { name: string }, script?: string): string | null {
  const name = failure.name.trim();
  // A runner's own path or a suite heading in the name is not a filter; keep to a plain test title.
  if (!name || name.length > 200 || /[\0\n\r]/.test(name)) return null;
  const pattern = shellQuote(name);
  const words = command.trim();
  // A package script is narrowed by what the script runs; the filter goes after `--` to reach it.
  const isScript = /^(npm|pnpm|yarn|bun)\s+(run\s+)?[\w:-]+\s*$/.test(words);
  const runner = isScript ? script ?? '' : words;
  const tail = isScript ? (words.startsWith('yarn') ? ' ' : ' -- ') : ' ';
  if (/\b(vitest|jest)\b/.test(runner)) return `${words}${tail}-t ${pattern}`;
  if (/\bmocha\b/.test(runner)) return `${words}${tail}--grep ${pattern}`;
  if (/\bpytest\b/.test(runner)) return `${words}${tail}-k ${pattern}`;
  if (isScript) return null;
  if (/^go test\b/.test(words)) return `${words} -run ${shellQuote(`^${name.replace(/[^A-Za-z0-9_]/g, '_')}$`)}`;
  if (/^cargo test\b/.test(words)) return `${words} ${pattern}`;
  return null;
}
