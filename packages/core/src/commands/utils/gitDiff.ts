import { spawnSync } from 'child_process';

/**
 * Get git diff for the project.
 * 
 * @param projectRoot Project root
 * @param staged Whether to get staged diff
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Git diff
 */
export function getGitDiff(projectRoot: string, staged = false): string {
  const args = staged ? ['diff', '--staged'] : ['diff', 'HEAD'];
  const proc = spawnSync('git', args, { cwd: projectRoot, encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 });
  if (proc.status !== 0 && !proc.stdout) {
    return proc.stderr?.trim() || '[ERROR] git diff failed';
  }
  return proc.stdout?.trim() || '(no changes)';
}
