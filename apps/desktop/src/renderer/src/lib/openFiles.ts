/** The files open in the File pane, as tabs: which they are, which one is in front, and how to name them. */
export interface OpenFiles {
  paths: readonly string[];
  active: string | null;
}

export const NO_FILES: OpenFiles = { paths: [], active: null };

/** More than this and the oldest tab that is not in front is closed to make room. */
export const MAX_OPEN_FILES = 8;

/** Open a file: an open one comes to the front, a new one is added after the others. */
export function openFile(state: OpenFiles, path: string): OpenFiles {
  if (!path) return state;
  if (state.paths.includes(path)) return state.active === path ? state : { ...state, active: path };
  const paths = [...state.paths, path];
  while (paths.length > MAX_OPEN_FILES) {
    const drop = paths.findIndex(item => item !== path);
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

/** Only one file, as in the dialog form of the viewer. */
export function onlyFile(path: string): OpenFiles {
  return path ? { paths: [path], active: path } : NO_FILES;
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

/** Remember which files have changes that are not saved yet. */
export function withDirty(dirty: readonly string[], path: string, isDirty: boolean): readonly string[] {
  const has = dirty.includes(path);
  if (isDirty === has) return dirty;
  return isDirty ? [...dirty, path] : dirty.filter(item => item !== path);
}
