import { PathIndex, dirname, joinPath, nearest } from './pathIndex.js';

/** One import that was matched to files of the project. */
export interface ResolvedImport {
  /** The module as written in the source. */
  spec: string;
  /** The project file it names. A package or folder import names several. */
  path: string;
  /** `relative`: the path says exactly where. `inferred`: matched by name against the project's files, so it can be wrong. */
  kind: 'relative' | 'inferred';
}

export interface ImportResolution {
  resolved: ResolvedImport[];
  /** What could not be matched to a project file: libraries, the standard library, and anything ambiguous. */
  external: string[];
}

interface Found { paths: string[]; kind: 'relative' | 'inferred' }
type Resolver = (spec: string, from: string, index: PathIndex) => Found | undefined;

const first = (paths: readonly (string | undefined)[], index: PathIndex): string | undefined => paths.find((path): path is string => path !== undefined && index.has(path));
const one = (path: string | undefined, kind: Found['kind']): Found | undefined => (path ? { paths: [path], kind } : undefined);
/** A name matched against the end of paths: used only when exactly one file is the nearest match. */
const byName = (from: string, index: PathIndex, ...suffixes: string[]): Found | undefined => {
  for (const suffix of suffixes) { const found = nearest(from, index.endingWith(suffix)); if (found) return { paths: [found], kind: 'inferred' }; }
  return undefined;
};
const unquote = (text: string): string => text.trim().replace(/^['"`]|['"`]$/g, '');

const TS_EXTENSIONS = ['.ts', '.tsx', '.d.ts', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'];
const TS_OF_JS: Record<string, string[]> = { '.js': ['.ts', '.tsx', '.js'], '.jsx': ['.tsx', '.jsx'], '.mjs': ['.mts', '.mjs'], '.cjs': ['.cts', '.cjs'] };

/** What the source may say with a relative or workspace-style module name; the parser gives the specifier alone. */
const resolveScript: Resolver = (spec, from, index) => {
  if (spec.startsWith('.')) {
    const base = joinPath(dirname(from), spec);
    if (base === undefined) return undefined;
    const extension = /\.[cm]?jsx?$/.exec(base)?.[0];
    const stem = extension ? base.slice(0, -extension.length) : base;
    const direct = extension ? TS_OF_JS[extension]!.map(ext => stem + ext) : [];
    const found = first([...direct, base, ...TS_EXTENSIONS.map(ext => base + ext), ...TS_EXTENSIONS.map(ext => `${base}/index${ext}`)], index);
    return one(found, 'relative');
  }
  if (spec.startsWith('node:')) return undefined;
  // A workspace package or an alias (`@scope/pkg/sub/file.js`, `@/components/x`): the part after the
  // package name is a path inside the project, matched by name.
  const parts = spec.split('/');
  const rest = parts.slice(spec.startsWith('@') && parts[0] !== '@' ? 2 : 1);
  if (!rest.length) return undefined;
  const stem = rest.join('/').replace(/\.[cm]?jsx?$/, '');
  return byName(from, index, ...TS_EXTENSIONS.map(ext => stem + ext), ...TS_EXTENSIONS.map(ext => `${stem}/index${ext}`));
};

/** A leading `?` marks a specifier worth trying that is not an error when nothing matches. */
const OPTIONAL = '?';

function pythonSpecs(raw: string): string[] {
  const from = /^\s*from\s+(\.*)([\w.]*)\s+import\s+(.+)$/s.exec(raw);
  if (from) {
    const [, dots, module, names] = from;
    // `from pkg import a, b`: the package itself, and any of the names that is a module inside it.
    const members = names!.replace(/[()]/g, '').split(',').map(name => name.trim().split(/\s+as\s+/)[0]!).filter(name => /^\w+$/.test(name));
    return [`${dots}${module}`, ...members.map(name => `${OPTIONAL}${dots}${module}${module ? '.' : ''}${name}`)];
  }
  const plain = /^\s*import\s+(.+)$/s.exec(raw);
  return plain ? plain[1]!.split(',').map(part => part.trim().split(/\s+as\s+/)[0]!).filter(Boolean) : [];
}

const resolvePython: Resolver = (spec, from, index) => {
  const dots = /^\.*/.exec(spec)![0].length;
  const module = spec.slice(dots).replace(/\./g, '/');
  if (dots) {
    let base: string | undefined = dirname(from);
    for (let level = 1; level < dots && base !== undefined; level++) base = base ? dirname(base) : undefined;
    if (base === undefined) return undefined;
    return one(first(module ? [joinPath(base, `${module}.py`), joinPath(base, `${module}/__init__.py`)] : [joinPath(base, '__init__.py')], index), 'relative');
  }
  return module ? byName(from, index, `${module}.py`, `${module}.pyi`, `${module}/__init__.py`) : undefined;
};

function goSpecs(raw: string): string[] {
  return [...raw.matchAll(/["`]([^"`\s]+)["`]/g)].map(match => match[1]!);
}

const resolveGo: Resolver = (spec, from, index) => {
  const segments = spec.split('/');
  // A path of one segment is the standard library ("fmt"); longer ones are matched from the whole path down to two segments.
  for (let length = segments.length; length >= 2; length--) {
    const directories = index.directoriesEndingWith(segments.slice(segments.length - length).join('/'));
    const files = directories.flatMap(directory => index.filesIn(directory)).filter(path => path.endsWith('.go') && !path.endsWith('_test.go'));
    if (files.length) return { paths: files, kind: 'inferred' };
  }
  void from;
  return undefined;
};

/** `import a.b.C;`, `import static a.b.C.method;`, `import a.b.*`, `import a.b.{C, D}`, `import a.b._`, `import a.b.C as D`. */
function jvmSpecs(raw: string): string[] {
  const match = /^\s*import\s+(?:static\s+)?([\w.]+?)(?:\.\{([^}]*)\}|(\.[*_])|\s|;|$)/.exec(raw);
  if (!match) return [];
  const [, name, group, wildcard] = match;
  if (group !== undefined) return group.split(',').map(item => item.trim().split(/\s*=>\s*/)[0]!).filter(item => /^\w+$/.test(item)).map(item => `${name}.${item}`);
  return [`${name}${wildcard ?? ''}`];
}

const JVM_EXTENSIONS: Record<string, string[]> = { java: ['.java'], kotlin: ['.kt', '.kts', '.java'], scala: ['.scala', '.sc', '.java'] };

function resolveJvm(language: string): Resolver {
  return (spec, from, index) => {
    const wildcard = /\.[*_]$/.test(spec);
    const segments = spec.replace(/\.[*_]$/, '').split('.');
    const extensions = JVM_EXTENSIONS[language]!;
    if (wildcard) {
      const files = index.directoriesEndingWith(segments.join('/')).flatMap(directory => index.filesIn(directory)).filter(path => extensions.some(ext => path.endsWith(ext)));
      // Scala's `import a.B._` takes the members of an object, which is a file, not a folder.
      if (files.length) return { paths: files, kind: 'inferred' };
    }
    // The last segments may be a nested class or a member: try the longest name first.
    for (let length = segments.length; length >= 2; length--) {
      const found = byName(from, index, ...extensions.map(ext => segments.slice(0, length).join('/') + ext));
      if (found) return found;
    }
    return undefined;
  };
}

function includeSpecs(raw: string): string[] {
  const match = /^\s*#\s*include\s*["<]([^">]+)[">]/.exec(raw);
  return match ? [match[1]!] : [];
}

const resolveInclude: Resolver = (spec, from, index) => {
  const beside = joinPath(dirname(from), spec);
  if (beside !== undefined && index.has(beside)) return { paths: [beside], kind: 'relative' };
  return byName(from, index, spec);
};

function rubySpecs(raw: string): string[] {
  const match = /^\s*(require_relative|require|load)\s*\(?\s*['"]([^'"]+)['"]/.exec(raw);
  return match ? [(match[1] === 'require_relative' ? './' : '') + match[2]!] : [];
}

const resolveRuby: Resolver = (spec, from, index) => {
  const stem = spec.replace(/\.rb$/, '');
  if (spec.startsWith('./') || spec.startsWith('../')) return one(first([joinPath(dirname(from), `${stem}.rb`)], index), 'relative');
  return byName(from, index, `${stem}.rb`);
};

function phpSpecs(raw: string): string[] {
  const match = /^\s*use\s+(?:function\s+|const\s+)?\\?([\w\\]+)\s*(?:as\s+\w+\s*)?;?\s*$/.exec(raw);
  return match ? [match[1]!] : [];
}

const resolvePhp: Resolver = (spec, from, index) => {
  const segments = spec.split('\\');
  // The namespace's first folders (the vendor name, a source root) rarely exist as folders: drop them one by one.
  for (let skip = 0; skip < segments.length - 1; skip++) {
    const found = byName(from, index, `${segments.slice(skip).join('/')}.php`);
    if (found) return found;
  }
  return undefined;
};

const luaSpecs = (raw: string): string[] => { const name = unquote(raw); return /^[\w.-]+$/.test(name) ? [name] : []; };
const resolveLua: Resolver = (spec, from, index) => byName(from, index, `${spec.replace(/\./g, '/')}.lua`, `${spec.replace(/\./g, '/')}/init.lua`);

function rustSpecs(raw: string): string[] {
  const module = /^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(\w+)\s*;/.exec(raw);
  if (module) return [`mod ${module[1]}`];
  const use = /^\s*(?:pub(?:\([^)]*\))?\s+)?use\s+(crate(?:::\w+)*)/.exec(raw);
  return use ? [use[1]!] : [];
}

const resolveRust: Resolver = (spec, from, index) => {
  const directory = dirname(from);
  const stem = from.slice(from.lastIndexOf('/') + 1).replace(/\.rs$/, '');
  if (spec.startsWith('mod ')) {
    const name = spec.slice(4);
    // `lib.rs`, `main.rs` and `mod.rs` own their folder; `a.rs` owns the folder `a`.
    const owner = ['lib', 'main', 'mod'].includes(stem) ? directory : joinPath(directory, stem);
    const found = first([joinPath(owner ?? directory, `${name}.rs`), joinPath(owner ?? directory, `${name}/mod.rs`), joinPath(directory, `${name}.rs`), joinPath(directory, `${name}/mod.rs`)], index);
    return one(found, 'relative');
  }
  const marker = from.lastIndexOf('/src/');
  const root = from.startsWith('src/') ? 'src' : marker >= 0 ? from.slice(0, marker + 4) : '';
  const segments = spec.split('::').slice(1);
  // `use crate::a::b::Item`: the file is the longest of a/b/Item, a/b, a that exists.
  for (let length = segments.length; length >= 1; length--) {
    const path = segments.slice(0, length).join('/');
    const found = first([joinPath(root, `${path}.rs`), joinPath(root, `${path}/mod.rs`)], index);
    if (found) return one(found, 'relative');
  }
  return undefined;
};

const dartSpecs = (raw: string): string[] => { const match = /^\s*(?:import|export|part)\s+['"]([^'"]+)['"]/.exec(raw); return match ? [match[1]!] : []; };
const resolveDart: Resolver = (spec, from, index) => {
  if (spec.startsWith('dart:')) return undefined;
  if (spec.startsWith('package:')) {
    const slash = spec.indexOf('/');
    if (slash < 0) return undefined;
    const rest = spec.slice(slash + 1);
    return byName(from, index, `lib/${rest}`, rest);
  }
  return one(first([joinPath(dirname(from), spec)], index), 'relative');
};

const haskellSpecs = (raw: string): string[] => { const match = /^\s*import\s+(?:safe\s+)?(?:qualified\s+)?([A-Z][\w.']*)/.exec(raw); return match ? [match[1]!] : []; };
const resolveHaskell: Resolver = (spec, from, index) => byName(from, index, `${spec.replace(/\./g, '/')}.hs`);

interface LanguageImports {
  specs(raw: string): string[];
  resolve: Resolver;
}

const script: LanguageImports = { specs: raw => [raw], resolve: resolveScript };

/** How each language names what it imports, and how that maps onto project files. A language not listed here has no resolution. */
const LANGUAGES: Readonly<Record<string, LanguageImports>> = {
  typescript: script, javascript: script,
  python: { specs: pythonSpecs, resolve: resolvePython },
  go: { specs: goSpecs, resolve: resolveGo },
  java: { specs: jvmSpecs, resolve: resolveJvm('java') }, kotlin: { specs: jvmSpecs, resolve: resolveJvm('kotlin') }, scala: { specs: jvmSpecs, resolve: resolveJvm('scala') },
  c: { specs: includeSpecs, resolve: resolveInclude }, cpp: { specs: includeSpecs, resolve: resolveInclude },
  ruby: { specs: rubySpecs, resolve: resolveRuby },
  php: { specs: phpSpecs, resolve: resolvePhp },
  lua: { specs: luaSpecs, resolve: resolveLua },
  rust: { specs: rustSpecs, resolve: resolveRust },
  dart: { specs: dartSpecs, resolve: resolveDart },
  haskell: { specs: haskellSpecs, resolve: resolveHaskell },
};

/** Whether imports of this language can be matched to files at all. */
export function canResolveImports(language: string): boolean {
  return language in LANGUAGES;
}

/**
 * Match a file's imports (as the parser reported them) to files of the project. Relative paths are
 * exact; names matched against the project's files are marked `inferred`, are used only when one
 * file is clearly the one, and never guess between equals. What cannot be matched is `external`.
 */
export function resolveImports(from: string, language: string, rawImports: readonly string[], index: PathIndex): ImportResolution {
  const handler = LANGUAGES[language];
  const resolved = new Map<string, ResolvedImport>();
  const external = new Set<string>();
  for (const raw of rawImports) {
    const specs = handler ? handler.specs(raw) : [];
    if (!specs.length) { external.add(raw.length > 120 ? `${raw.slice(0, 117)}...` : raw); continue; }
    for (const written of specs) {
      const optional = written.startsWith(OPTIONAL);
      const spec = optional ? written.slice(1) : written;
      const found = handler!.resolve(spec, from, index);
      const targets = found?.paths.filter(path => path !== from) ?? [];
      if (!found || !targets.length) { if (!optional) external.add(spec); continue; }
      for (const path of targets) if (!resolved.has(path)) resolved.set(path, { spec, path, kind: found.kind });
    }
  }
  return { resolved: [...resolved.values()], external: [...external] };
}
