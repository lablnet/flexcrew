/**
 * A synthetic project of any size whose answers are known by construction. Files are
 * produced from a seed and an index, so the same seed gives the same project on every machine, and
 * what a file declares, imports and calls is decided before it is written. The index is then
 * checked against that, never against its own output.
 *
 * Shape: file `i` is `src/<group>/mod<i>.ts` (or `.py` for some). Each declares one function with
 * a name no other file has (`<verb><Noun><i>`), a class with a method, and imports 0-3 earlier
 * files by relative path, calling the function it imports from each. That makes "which files use
 * this function" a fact: the files that import it.
 */

export interface GeneratedFile {
  path: string;
  source: string;
  language: 'typescript' | 'python';
  /** The unique top-level function this file declares. */
  functionName: string;
  /** The class this file declares. */
  className: string;
  /** Indexes of the earlier files this one imports and calls. */
  imports: number[];
}

/** Small seeded generator (mulberry32), so a project is reproducible. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VERBS = ['parse', 'load', 'build', 'render', 'merge', 'resolve', 'format', 'create', 'update', 'collect', 'validate', 'compute', 'fetch', 'encode', 'filter'];
const NOUNS = ['Config', 'Token', 'Session', 'Report', 'Route', 'Cache', 'Schema', 'Record', 'Stream', 'Batch', 'Query', 'Bundle', 'Metric', 'Policy', 'Ticket'];
const GROUPS = ['core', 'net', 'store', 'view', 'tools', 'auth', 'jobs', 'cli'];

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)]!;

export interface GeneratorOptions { seed?: number; pythonShare?: number }

/** The i-th file of the project. Independent of `count`: a bigger project extends a smaller one. */
export function fileSpec(index: number, options: GeneratorOptions = {}): GeneratedFile {
  const seed = options.seed ?? 1;
  const random = seeded(seed * 1_000_003 + index);
  const python = random() < (options.pythonShare ?? 0.1);
  const verb = pick(VERBS, random);
  const noun = pick(NOUNS, random);
  // The index in the name makes every function and class unique across the project.
  const functionName = `${verb}${noun}${index}`;
  const className = `${noun}Store${index}`;
  const group = GROUPS[index % GROUPS.length]!;
  const wanted = index === 0 ? 0 : Math.floor(random() * 4);
  const imports = new Set<number>();
  for (let i = 0; i < wanted; i++) imports.add(Math.floor(random() * index));
  const chosen = [...imports].sort((a, b) => a - b);
  const path = `src/${group}/mod${index}.${python ? 'py' : 'ts'}`;
  return { path, language: python ? 'python' : 'typescript', functionName, className, imports: chosen, source: '' };
}

function render(file: GeneratedFile, targets: GeneratedFile[], variant = 0): string {
  const lines: string[] = [];
  if (file.language === 'typescript') {
    for (const target of targets) lines.push(`import { ${target.functionName} } from '${relativeSpecifier(file.path, target.path)}';`);
    lines.push('', `export function ${file.functionName}(input: string, count = ${variant}): string {`);
    lines.push(`  const parts = [input, String(count)];`);
    for (const target of targets) lines.push(`  parts.push(${target.functionName}(input));`);
    lines.push(`  return parts.join(':');`, '}', '');
    lines.push(`export class ${file.className} {`, `  private items: string[] = [];`, `  add(value: string): number {`, `    this.items.push(${file.functionName}(value));`, `    return this.items.length;`, `  }`, '}', '');
  } else {
    for (const target of targets) lines.push(`from ${relativeModule(file.path, target.path)} import ${target.functionName}`);
    lines.push('', '', `def ${file.functionName}(value, count=${variant}):`, `    parts = [value, str(count)]`);
    for (const target of targets) lines.push(`    parts.append(${target.functionName}(value))`);
    lines.push(`    return ':'.join(parts)`, '', '', `class ${file.className}:`, `    def __init__(self):`, `        self.items = []`, '', `    def add(self, value):`, `        self.items.append(${file.functionName}(value))`, `        return len(self.items)`, '');
  }
  return lines.join('\n');
}

/** `./mod3.js` or `../net/mod3.js`: the specifier TypeScript uses for a file that is really `.ts`. */
export function relativeSpecifier(from: string, to: string): string {
  const fromParts = from.split('/').slice(0, -1);
  const toParts = to.split('/');
  let common = 0;
  while (common < fromParts.length && common < toParts.length - 1 && fromParts[common] === toParts[common]) common++;
  const up = fromParts.length - common;
  const rest = toParts.slice(common).join('/').replace(/\.ts$/, '.js');
  return (up ? '../'.repeat(up) : './') + rest;
}

/** Python imports are by module path from the project root; `src/net/mod3.py` is `src.net.mod3`. */
function relativeModule(_from: string, to: string): string {
  return to.replace(/\.py$/, '').replaceAll('/', '.');
}

/** Everything a generated project of `count` files holds. */
export function generateProject(count: number, options: GeneratorOptions = {}): GeneratedFile[] {
  const drawn = Array.from({ length: count }, (_, i) => fileSpec(i, options));
  // A file imports only files of its own language: a Python file cannot import `mod8.ts`.
  const specs = drawn.map(spec => ({ ...spec, imports: spec.imports.filter(i => drawn[i]!.language === spec.language) }));
  return specs.map(spec => ({ ...spec, source: render(spec, spec.imports.map(i => specs[i]!)) }));
}

/** A file with a different body and the same declarations: a body edit that must not change symbol ids. */
export function mutate(file: GeneratedFile, all: readonly GeneratedFile[], round: number): string {
  return render(file, file.imports.map(i => all[i]!), round + 1);
}

/** The indexes of the files that import file `index`: the true answer to "who uses this". */
export function importersOf(project: readonly GeneratedFile[], index: number): number[] {
  const result: number[] = [];
  project.forEach((file, i) => { if (file.imports.includes(index)) result.push(i); });
  return result;
}
