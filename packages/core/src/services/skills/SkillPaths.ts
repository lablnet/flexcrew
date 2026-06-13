import * as fs from 'node:fs';
import * as path from 'node:path';
import type { SkillWorkspacePaths } from '../../types/bridge.js';

/** Map complete path arguments, never replace host path substrings in document content. */
export function mapSkillArgument(argument: string, host: SkillWorkspacePaths, guest: SkillWorkspacePaths): string {
  const flag = argument.match(/^(--?[^=]+=)([\s\S]*)$/);
  const value = flag?.[2] ?? argument;
  if (!path.isAbsolute(value)) return argument;
  for (const key of ['skillRoot', 'workspaceRoot'] as const) {
    const source = host[key];
    const roots = new Set([path.resolve(source), fs.realpathSync(source)]);
    for (const root of roots) {
      const relative = path.relative(root, path.resolve(value));
      if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) continue;
      const translated = path.posix.join(guest[key], relative.split(path.sep).join('/'));
      return (flag?.[1] ?? '') + translated;
    }
  }
  // Could be literal text or a guest-local file; no unrelated host directory is shared.
  return argument;
}
