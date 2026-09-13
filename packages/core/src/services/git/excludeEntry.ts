import type { RepoAccess } from '../remote/repoAccess.js';

/**
 * Keep a folder FlexCrew creates inside a repository (worktrees, rewind backups) out of the project's own status,
 * through `info/exclude` rather than the project's `.gitignore`. Best effort: failing to hide a folder stops nothing.
 */
export function excludeFromGitStatus(access: RepoAccess, repoRoot: string, line: string): void {
  const common = access.git(repoRoot, ['rev-parse', '--git-common-dir']);
  if (!common.ok) return;
  const exclude = access.path.resolve(repoRoot, common.stdout.trim(), 'info', 'exclude');
  try {
    const current = access.kindOf(exclude) === 'file' ? access.readFile(exclude).toString('utf8') : '';
    if (current.split(/\r?\n/).includes(line)) return;
    access.mkdirp(access.path.dirname(exclude));
    access.writeFileAtomic(exclude, Buffer.from(`${current}${current && !current.endsWith('\n') ? '\n' : ''}${line}\n`, 'utf8'));
  } catch {
    // See above.
  }
}
