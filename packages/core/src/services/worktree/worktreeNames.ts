/** Where per-chat Git worktrees live. Branch naming rules are in `branchNames.ts`. */
import * as path from 'node:path';

export * from './branchNames.js';

/** Folder, inside the repository, that holds FlexCrew's worktrees. */
export const WORKTREES_DIR = path.join('.flexcrew', 'worktrees');

/** Where a chat's worktree lives: `<repo>/.flexcrew/worktrees/<slug>`. */
export function worktreePath(repoRoot: string, slug: string): string {
  return path.join(repoRoot, WORKTREES_DIR, slug);
}
