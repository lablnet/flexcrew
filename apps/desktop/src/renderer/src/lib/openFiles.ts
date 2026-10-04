/** The files open in the File pane, as tabs: which they are, which one is in front, and how to name them. */
export interface OpenFiles {
  paths: readonly string[];
  active: string | null;
}

export const NO_FILES: OpenFiles = { paths: [], active: null };

/** More than this and the oldest tab that is not in front is closed to make room. */
export const MAX_OPEN_FILES = 8;

/**
 * Open a file: an open one comes to the front, a new one is added after the others. To stay within
 * the cap the oldest tab is closed, but never one in `keep` (files whose changes would be lost);
 * when every other tab is kept, the cap is exceeded rather than losing work.
 */
export function openFile(state: OpenFiles, path: string, keep: readonly string[] = []): OpenFiles {
  if (!path) return state;
  if (state.paths.includes(path)) return state.active === path ? state : { ...state, active: path };
  const paths = [...state.paths, path];
  while (paths.length > MAX_OPEN_FILES) {
    const drop = paths.findIndex(item => item !== path && !keep.includes(item));
    if (drop === -1) break;
    paths.splice(drop, 1);
  }
  return { paths, active: path };
}

export function activateFile(state: OpenFiles, path: string): OpenFiles {
  return state.paths.includes(path) && state.active !== path ? { ...state, active: path } : state;
}

/** Close a tab. When it was in front, the one after it comes forward (or the one before, at the end). */
export function closeFile(state: OpenFiles, path: string): OpenFiles {
  const index = state.paths.indexOf(path);
  if (index === -1) return state;
  const paths = state.paths.filter(item => item !== path);
  if (state.active !== path) return { ...state, paths };
  return { paths, active: paths[index] ?? paths[index - 1] ?? null };
}

/** Only the open files in `keep`, in their order; the one in front stays in front when it is kept. */
export function keepFiles(state: OpenFiles, keep: readonly string[]): OpenFiles {
  const paths = state.paths.filter(path => keep.includes(path));
  if (paths.length === 0) return NO_FILES;
  if (paths.length === state.paths.length) return state;
  return { paths, active: state.active && paths.includes(state.active) ? state.active : paths[0]! };
}

const baseName = (path: string): string => path.split(/[/\\]/).filter(Boolean).pop() ?? path;

/** Tab names: the file name, plus its folder when two open files share a name. */
export function tabLabels(paths: readonly string[]): Record<string, string> {
  const counts = new Map<string, number>();
  for (const path of paths) counts.set(baseName(path), (counts.get(baseName(path)) ?? 0) + 1);
  const labels: Record<string, string> = {};
  for (const path of paths) {
    const name = baseName(path);
    if ((counts.get(name) ?? 0) < 2) { labels[path] = name; continue; }
    const parts = path.split(/[/\\]/).filter(Boolean);
    labels[path] = parts.length > 1 ? `${parts[parts.length - 2]}/${name}` : name;
  }
  return labels;
}

/** What an open file's editor reports: unsaved text, and whether closing it now would lose that text. */
export interface FileChangesState {
  dirty: boolean;
  atRisk: boolean;
}

/** The latest report of each open file, by path. */
export type FileChanges = Readonly<Record<string, FileChangesState>>;

export const NO_CHANGES: FileChanges = {};

/** `changes` with one editor's report; the same object when nothing changed. */
export function recordChanges(changes: FileChanges, path: string, next: FileChangesState): FileChanges {
  const known = changes[path];
  if (known && known.dirty === next.dirty && known.atRisk === next.atRisk) return changes;
  return { ...changes, [path]: next };
}

/** Only the reports of files that are still open; the same object when none was closed. */
export function changesOfOpen(changes: FileChanges, paths: readonly string[]): FileChanges {
  const kept = Object.entries(changes).filter(([path]) => paths.includes(path));
  return kept.length === Object.keys(changes).length ? changes : Object.fromEntries(kept);
}

/** The open files whose report has `flag` set, in tab order. */
export function filesWith(paths: readonly string[], changes: FileChanges, flag: keyof FileChangesState): readonly string[] {
  return paths.filter(path => changes[path]?.[flag]);
}
