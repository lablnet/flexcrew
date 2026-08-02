/** Where per-chat Git worktrees live. Branch naming rules are in `branchNames.ts`. */
import * as path from 'node:path';

export * from './branchNames.js';

/** Folder, inside the repository, that holds FlexCrew's worktrees. */
export const WORKTREES_DIR = path.join('.flexcrew', 'worktrees');

/** The same folder as path segments, so a machine with other path rules can join them itself. */
export const WORKTREES_PARTS = ['.flexcrew', 'worktrees'] as const;

/** Where a chat's worktree lives: `<repo>/.flexcrew/worktrees/<slug>`. */
export function worktreePath(repoRoot: string, slug: string, pathApi: Pick<typeof path, 'join'> = path): string {
  return pathApi.join(repoRoot, ...WORKTREES_PARTS, slug);
}
