/**
 * A worktree for one writing specialist (subagent), so several of them can change the same
 * repository at the same time without touching each other's files or the chat's own folder.
 *
 * It is a session worktree like a chat's (`sessionWorktrees.ts`), named after the specialist's id:
 * `<repo>/.flexcrew/worktrees/<id>` on its own branch, starting at the commit the chat's folder is
 * on. When the specialist ends, what it left uncommitted is committed on that branch and the
 * calling agent is told the branch; nothing is merged here. A worktree the specialist changed
 * nothing in is removed again. A worktree that holds work is never removed by this module.
 */
import type { AgentRole } from '../../types/agent.js';
import { localRepoAccess } from '../remote/repoAccess.js';
import { worktreeSlug } from './branchNames.js';
import { canUseWorktree, createSessionWorktree, hasWork, listSessionWorktrees, removeSessionWorktree, worktreeWork, type RemoveWorktreeResult, type SessionWorktree, type WorktreeWork } from './sessionWorktrees.js';

/** Roles that change files with their own tools; only they gain anything from a worktree. */
const WRITING_ROLES: ReadonlySet<AgentRole> = new Set<AgentRole>(['coding']);

/** Files named in the note about what a specialist changed. */
const LISTED_FILES = 20;

/**
 * Why this specialist cannot have its own worktree, or null when it can.
 *
 * @param input The specialist's role and where the chat works
 */
export function specialistWorktreeRefusal(input: { role: AgentRole; folder: string; remote: boolean }): string | null {
  if (!WRITING_ROLES.has(input.role)) return `Only a coding specialist can work in its own worktree; "${input.role}" changes no files.`;
  if (input.remote) return 'A specialist cannot have its own worktree in a chat that works on another machine yet.';
  if (!canUseWorktree(input.folder)) return 'This folder is not a Git repository with a commit, so a specialist cannot have its own worktree.';
  return null;
}

/**
 * Create the worktree of one specialist, starting at the commit the chat's folder is on.
 * Uncommitted changes in that folder are not part of it. Throws with a readable reason.
 *
 * @param input The chat's folder, the specialist's id and name, and the branch prefix setting
 */
export function createSpecialistWorktree(input: { folder: string; id: string; title: string; branchPrefix?: string }): SessionWorktree {
  // The chat may itself work in a worktree: the specialist starts from that folder's commit, not the main checkout's.
  const head = localRepoAccess.git(input.folder, ['rev-parse', '--verify', 'HEAD^{commit}']);
  if (!head.ok) throw new Error('This repository has no commits yet. Make a first commit, then try again.');
  // The branch says what the work is; the id keeps two specialists with the same name apart.
  const named = worktreeSlug(input.title.toLowerCase());
  return createSessionWorktree({
    folder: input.folder,
    sessionName: input.id,
    branchPrefix: input.branchPrefix,
    branchSlug: named ? `${named}-${input.id.slice(-5)}` : input.id,
    startPoint: head.stdout.trim(),
  });
}

/** What a specialist is told about its worktree, after its task. */
export function specialistWorktreeBrief(worktree: SessionWorktree): string {
  return [
    `You work in your own copy of the repository: a Git worktree at ${worktree.path} on the branch ${worktree.branch}. It starts at the last commit; changes the other agent has not committed are not in it.`,
    'Change files only inside it. Do not push, merge, switch branches or touch the original folder. What you leave uncommitted is committed on your branch for you when you finish.',
    'In your report, list the files you changed and how to check the change.',
  ].join('\n');
}

export interface SpecialistWorktreeOutcome {
  /** What the calling agent is told, appended to the specialist's report. */
  note: string;
  /** False when the worktree was removed because nothing was changed in it. */
  kept: boolean;
}

/**
 * Close a specialist's worktree after its run: commit what it left uncommitted, and tell the
 * calling agent which branch holds the work. Never throws and never removes a worktree that
 * holds work.
 *
 * @param worktree The specialist's worktree
 * @param title The specialist's name, for the commit message
 */
export function finishSpecialistWorktree(worktree: SessionWorktree, title: string): SpecialistWorktreeOutcome {
  const { git } = localRepoAccess;
  try {
    let work = worktreeWork(worktree);
    // Removal checks for work again; if some appeared in between, the worktree stays and is reported below.
    if (!hasWork(work) && removeSessionWorktree(worktree).status === 'removed') {
      return { kept: false, note: '[WORKTREE] The specialist changed no files, so its worktree and branch were removed.' };
    }
    work = worktreeWork(worktree);
    let uncommittedNote = '';
    if (work.uncommitted.length > 0) {
      const staged = git(worktree.path, ['add', '--all']);
      const committed = staged.ok ? git(worktree.path, ['commit', '--no-verify', '--message', `Specialist: ${title.replace(/\s+/g, ' ').trim().slice(0, 100) || worktree.sessionName}`]) : staged;
      if (committed.ok) work = worktreeWork(worktree);
      else uncommittedNote = ` ${work.uncommitted.length} changed file(s) could not be committed (${(committed.stderr || committed.stdout).trim().split('\n')[0] || 'unknown error'}); they are still in the folder.`;
    }
    const files = git(worktree.path, ['diff', '--name-only', worktree.baseCommit, 'HEAD']).stdout.split('\n').filter(Boolean);
    const listed = files.slice(0, LISTED_FILES).join(', ') + (files.length > LISTED_FILES ? ` and ${files.length - LISTED_FILES} more` : '');
    return {
      kept: true,
      note: [
        `[WORKTREE] The specialist worked in its own worktree. Nothing was merged and your folder is unchanged.${uncommittedNote}`,
        `Branch: ${worktree.branch} (${work.unpushed.length} commit${work.unpushed.length === 1 ? '' : 's'})`,
        `Folder: ${worktree.path}`,
        files.length ? `Files changed: ${listed}` : 'Files changed: none committed',
        `To review: git diff HEAD...${worktree.branch}. To take the work: git merge ${worktree.branch} in your folder. Merge only work you have reviewed; two specialists that changed the same file need the conflict resolved by you.`,
      ].join('\n'),
    };
  } catch (error) {
    return { kept: true, note: `[WORKTREE] The specialist worked in ${worktree.path} on the branch ${worktree.branch}. Its state could not be read (${error instanceof Error ? error.message : String(error)}); look at that folder before merging.` };
  }
}

/** Ids of specialists start with this; their worktrees are named after the id. */
const SPECIALIST_PREFIX = 'sub-';

/** A specialist's worktree that still exists, with what it holds. */
export interface SpecialistBranch {
  /** The specialist's id; names the worktree. */
  id: string;
  branch: string;
  path: string;
  createdAt: string;
  /** Commits and uncommitted files that exist only there. */
  work: WorktreeWork;
}

/**
 * The specialist worktrees of the repository `folder` belongs to, newest first. They stay until
 * the user removes them, because each holds work nobody has merged yet.
 *
 * @param folder A folder of the repository
 */
export function listSpecialistBranches(folder: string): SpecialistBranch[] {
  if (!canUseWorktree(folder)) return [];
  return listSessionWorktrees(folder)
    .filter((worktree) => worktree.sessionName.startsWith(SPECIALIST_PREFIX))
    .map((worktree) => {
      let work: WorktreeWork = { uncommitted: [], unpushed: [] };
      try {
        work = worktreeWork(worktree);
      } catch {
        // A worktree Git cannot read is still listed, so it can be removed.
      }
      return { id: worktree.sessionName, branch: worktree.branch, path: worktree.path, createdAt: worktree.createdAt, work };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Remove a specialist's worktree and branch. With work in it nothing is removed until the caller
 * passes back, as `confirmedLoss`, exactly the work the user was shown.
 *
 * @param folder A folder of the repository
 * @param id The specialist's id
 * @param confirmedLoss The work the user agreed to lose
 */
export function removeSpecialistBranch(folder: string, id: string, confirmedLoss?: WorktreeWork): RemoveWorktreeResult | { status: 'missing' } {
  if (!id.startsWith(SPECIALIST_PREFIX)) return { status: 'missing' };
  const worktree = listSessionWorktrees(folder).find((candidate) => candidate.sessionName === id);
  return worktree ? removeSessionWorktree(worktree, confirmedLoss) : { status: 'missing' };
}
