/**
 * The files of a project, arranged for the lookups an import needs: does this exact path exist,
 * which files end with this path, which files sit in this folder. Paths are relative to the
 * project root with forward slashes, as the index names them. Pure, no file system.
 */
export class PathIndex {
  private readonly all: ReadonlySet<string>;
  private readonly byBase = new Map<string, string[]>();
  private readonly byDirectory = new Map<string, string[]>();
  private readonly directoriesByBase = new Map<string, string[]>();

  constructor(paths: Iterable<string>) {
    this.all = new Set(paths);
    for (const path of this.all) {
      const slash = path.lastIndexOf('/');
      const base = path.slice(slash + 1);
      const directory = slash < 0 ? '' : path.slice(0, slash);
      (this.byBase.get(base) ?? this.byBase.set(base, []).get(base)!).push(path);
      let files = this.byDirectory.get(directory);
      if (!files) {
        files = [];
        this.byDirectory.set(directory, files);
        const directoryBase = directory.slice(directory.lastIndexOf('/') + 1);
        (this.directoriesByBase.get(directoryBase) ?? this.directoriesByBase.set(directoryBase, []).get(directoryBase)!).push(directory);
      }
      files.push(path);
    }
  }

  has(path: string): boolean { return this.all.has(path); }

  /** Files whose path is `suffix` or ends with `/suffix`: a match is whole path segments, never a piece of a name. */
  endingWith(suffix: string): string[] {
    const clean = suffix.replace(/^\.?\//, '');
    const base = clean.slice(clean.lastIndexOf('/') + 1);
    return (this.byBase.get(base) ?? []).filter(path => path === clean || path.endsWith(`/${clean}`));
  }

  /** The files directly inside a folder ('' is the project root). */
  filesIn(directory: string): string[] { return this.byDirectory.get(directory) ?? []; }

  /** Folders that are `suffix` or end with `/suffix`. */
  directoriesEndingWith(suffix: string): string[] {
    const base = suffix.slice(suffix.lastIndexOf('/') + 1);
    return (this.directoriesByBase.get(base) ?? []).filter(directory => directory === suffix || directory.endsWith(`/${suffix}`));
  }
}

export const dirname = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** Join a folder and a relative path, resolving `.` and `..`. Undefined when it would leave the project. */
export function joinPath(directory: string, relative: string): string | undefined {
  const parts = directory ? directory.split('/') : [];
  for (const part of relative.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') { if (!parts.length) return undefined; parts.pop(); } else parts.push(part);
  }
  return parts.join('/');
}

/** How many leading folders two paths share: the measure of which of several files is nearest. */
export function sharedDirectories(a: string, b: string): number {
  const left = dirname(a).split('/').filter(Boolean);
  const right = dirname(b).split('/').filter(Boolean);
  let shared = 0;
  while (shared < left.length && shared < right.length && left[shared] === right[shared]) shared++;
  return shared;
}

/** The one file nearest to `from` among several, or undefined when two are equally near. */
export function nearest(from: string, candidates: readonly string[]): string | undefined {
  if (candidates.length === 1) return candidates[0];
  let best: string | undefined;
  let bestShared = -1;
  let tie = false;
  for (const candidate of candidates) {
    const shared = sharedDirectories(from, candidate);
    if (shared > bestShared) { best = candidate; bestShared = shared; tie = false; } else if (shared === bestShared) tie = true;
  }
  return tie ? undefined : best;
}
