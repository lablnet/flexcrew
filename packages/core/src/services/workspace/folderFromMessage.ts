/**
 * A folder named in the user's own first message, to use as a new chat's folder.
 *
 * A Code chat without a folder treats every path as outside its workspace, so the first read of a
 * folder the user had just named asked for access in a dialog. Claude Code instead takes a folder
 * written in the message as the workspace. This is the rule for when FlexCrew does the same:
 *
 * - only the user's own words (the host calls it for a typed message, never for tool output or a file);
 * - an absolute path (`C:\...`, `C:/...`, `/...`, `~/...`), quoted or not;
 * - it must exist and be a folder, and may not be a drive or filesystem root or the home folder itself;
 * - exactly one such folder: with two or more nothing is chosen, so the agent asks as before.
 *
 * Pure: the disk is reached only through `FolderProbe`.
 */
export interface FolderProbe {
  /** The real path of an existing folder, or null when it does not exist or is not a folder. */
  folder(candidate: string): string | null;
  home: string;
  windows: boolean;
}

/** Bounds, so a long paste is not searched path by path. */
const LIMITS = { textChars: 20_000, candidates: 20, pathChars: 1024 } as const;

const QUOTED = /["'`]((?:[A-Za-z]:[\\/]|~[\\/]|\/)[^"'`\r\n]{1,1024})["'`]/g;
const BARE = /(?:^|[\s(<\[{,;])((?:[A-Za-z]:[\\/]|~[\\/]|\/)[^\s"'`<>|*?]{0,1024})/g;

/** Absolute-looking paths in the text, in order, without trailing punctuation. */
export function pathsInText(text: string): string[] {
  const body = text.slice(0, LIMITS.textChars);
  const found: string[] = [];
  for (const pattern of [QUOTED, BARE]) {
    for (const match of body.matchAll(pattern)) {
      const candidate = match[1].replace(/[.,;:!?)\]}>]+$/, '');
      if (candidate.length > 1 && candidate.length <= LIMITS.pathChars && !found.includes(candidate)) found.push(candidate);
      if (found.length >= LIMITS.candidates) return found;
    }
  }
  return found;
}

/** The one existing folder the text names, or null. */
export function folderFromMessage(text: string, probe: FolderProbe): string | null {
  const key = (folder: string) => (probe.windows ? folder.toLowerCase() : folder).replace(/[\\/]+$/, '');
  const folders = new Map<string, string>();
  for (const candidate of pathsInText(text)) {
    const expanded = /^~[\\/]/.test(candidate) ? probe.home + candidate.slice(1) : candidate;
    const real = probe.folder(expanded);
    if (!real || isRoot(real) || key(real) === key(probe.home)) continue;
    folders.set(key(real), real);
  }
  return folders.size === 1 ? [...folders.values()][0] : null;
}

/** A drive (`C:\`), a share root (`\\server\share`) or `/`: never a chat's folder. */
function isRoot(folder: string): boolean {
  const trimmed = folder.replace(/[\\/]+$/, '');
  return trimmed === '' || /^[A-Za-z]:$/.test(trimmed) || /^\\\\[^\\]+\\[^\\]+$/.test(trimmed);
}
