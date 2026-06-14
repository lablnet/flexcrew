import * as fs from 'node:fs';
import * as path from 'node:path';
import { z } from 'zod';

const dependencyList = z.array(z.string().regex(/^[A-Za-z0-9_.-]+(?:\|[A-Za-z0-9_.-]+)*$/)).default([]);
const dependencyGroup = z.object({ python: dependencyList, binaries: dependencyList });
const requirements = dependencyGroup.extend({
  /** At least one complete group must be present (for example Poppler OR PyMuPDF). */
  anyOf: z.array(dependencyGroup).min(1).optional(),
});
const manifest = z.record(z.string(), requirements);
export type ScriptDependencies = z.infer<typeof requirements>;

/** Per-script dependencies avoid requiring LibreOffice just to author or inspect a file. */
export function readScriptDependencies(root: string, script: string): z.infer<typeof requirements> {
  const file = path.join(root, 'scripts', 'requirements.json');
  if (!fs.existsSync(file)) return { python: [], binaries: [] };
  if (fs.statSync(file).size > 64 * 1024) throw new Error('Dependency manifest exceeds 64 KB.');
  const relative = path.relative(fs.realpathSync(root), fs.realpathSync(file));
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Dependency manifest must stay inside the skill.');
  return manifest.parse(JSON.parse(fs.readFileSync(file, 'utf8')))[script] ?? { python: [], binaries: [] };
}

/** Checks installed distributions and executable alternatives inside the same VM as execution. */
export function dependencyProbe(dependencies: z.infer<typeof requirements>): string | null {
  if (!dependencies.python.length && !dependencies.binaries.length && !dependencies.anyOf?.length) return null;
  return [
    'import importlib.metadata, shutil, sys',
    `requirements = ${JSON.stringify(dependencies)}`,
    'def missing_for(group):',
    '    missing = []',
    '    for alternatives in group["python"]:',
    '        found = False',
    '        for package in alternatives.split("|"):',
    '            try:',
    '                importlib.metadata.version(package)',
    '                found = True',
    '            except importlib.metadata.PackageNotFoundError:',
    '                pass',
    '        if not found: missing.append("Python package: " + alternatives)',
    '    for alternatives in group["binaries"]:',
    '        if not any(shutil.which(binary) for binary in alternatives.split("|")):',
    '            missing.append("system binary: " + alternatives)',
    '    return missing',
    'missing = missing_for(requirements)',
    'choices = [missing_for(group) for group in requirements.get("anyOf", [])]',
    'if choices and all(choices):',
    '    missing.append("one complete alternative required: " + " OR ".join(", ".join(choice) for choice in choices))',
    'if missing:',
    '    print("Missing VM dependencies: " + "; ".join(missing), file=sys.stderr)',
    '    sys.exit(1)',
  ].join('\n');
}
