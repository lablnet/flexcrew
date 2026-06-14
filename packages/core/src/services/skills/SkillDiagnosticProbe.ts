import { z } from 'zod';
import { shellQuote } from '../../utils/shellQuote.js';
import type { ScriptDependencies } from './SkillDependencies.js';

const resultSchema = z.object({
  python: z.record(z.string(), z.boolean()),
  binaries: z.record(z.string(), z.boolean()),
});
export type SkillProbeResult = z.infer<typeof resultSchema>;

/** Static metadata/executable checks only: no skill scripts, package imports, installs or network. */
export function buildSkillDiagnosticProbe(declarations: ScriptDependencies[], interpreters: string[]): string {
  const packages = new Set<string>();
  const binaries = new Set<string>(['python3', ...interpreters]);
  for (const declaration of declarations) {
    for (const group of [declaration, ...(declaration.anyOf ?? [])]) {
      for (const entry of group.python) for (const name of entry.split('|')) packages.add(name);
      for (const entry of group.binaries) for (const name of entry.split('|')) binaries.add(name);
    }
  }
  const binaryNames = [...binaries].sort();
  const python = [
    'import importlib.metadata, json, shutil',
    `packages = ${JSON.stringify([...packages].sort())}`,
    `binaries = ${JSON.stringify(binaryNames)}`,
    'def installed(name):',
    '    try:',
    '        importlib.metadata.version(name)',
    '        return True',
    '    except importlib.metadata.PackageNotFoundError:',
    '        return False',
    'print(json.dumps({"python": {name: installed(name) for name in packages}, "binaries": {name: bool(shutil.which(name)) for name in binaries}}))',
  ].join('\n');
  // Still report Node/shell availability when the guest has no Python interpreter.
  const fallback = [
    `printf '%s' ${shellQuote('{"python":{},"binaries":{')}`,
    ...binaryNames.flatMap((name, index) => [
      `printf '%s' ${shellQuote(`${index ? ',' : ''}${JSON.stringify(name)}:`)}`,
      `if command -v ${shellQuote(name)} >/dev/null 2>&1; then printf true; else printf false; fi`,
    ]),
    `printf '%s' '}}'`,
  ].join('\n');
  return `if command -v python3 >/dev/null 2>&1; then python3 -I -B -c ${shellQuote(python)}; else\n${fallback}\nfi`;
}

export function parseSkillDiagnosticProbe(stdout: string): SkillProbeResult {
  if (stdout.length > 64 * 1024) throw new Error('Dependency check response exceeded its limit.');
  return resultSchema.parse(JSON.parse(stdout));
}
