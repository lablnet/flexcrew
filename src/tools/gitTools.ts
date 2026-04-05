import { z } from 'zod';
import { spawnSync } from 'child_process';
import { CoreTool } from './base.js';
import { Workspace } from '../core/workspace.js';

export function setWorkspace(ws: Workspace): void {
  CoreTool.setWorkspace(ws);
}

function runGit(args: string[], timeout: number = 15000): string {
  const ws = CoreTool.workspace;
  try {
    const proc = spawnSync('git', args, {
      cwd: ws.root,
      encoding: 'utf-8',
      timeout,
    });

    const stdout = proc.stdout || '';
    const stderr = proc.stderr || '';
    const combined = (stdout + '\n' + stderr).trim();

    if (proc.status !== 0 && proc.status !== null) {
      return combined || `(git ${args.join(' ')} exited ${proc.status})`;
    }

    return combined || `(git ${args.join(' ')} completed successfully)`;
  } catch (e: any) {
    if (e.code === 'ENOENT') {
      return '[ERROR] git is not installed or not in PATH';
    }
    return `[ERROR] git failed: ${e.message || e}`;
  }
}

const gitStatusSchema = z.object({});

export class GitStatusTool extends CoreTool<typeof gitStatusSchema> {
  name = 'git_status';
  description = 'Show `git status` for the current project.';
  schema = gitStatusSchema;

  async _call(): Promise<string> {
    return runGit(['status', '--short', '--branch']);
  }
}

const gitDiffSchema = z.object({
  path: z.string().optional().describe('Optional relative path of the file/folder to diff')
});

export class GitDiffTool extends CoreTool<typeof gitDiffSchema> {
  name = 'git_diff';
  description = 'Show unstaged changes. Optionally for a specific file or directory.';
  schema = gitDiffSchema;

  async _call({ path: diffPath = '' }: z.infer<typeof gitDiffSchema>): Promise<string> {
    const args = ['diff'];
    if (diffPath) {
      args.push(diffPath);
    }
    return runGit(args);
  }
}

const gitDiffStagedSchema = z.object({});

export class GitDiffStagedTool extends CoreTool<typeof gitDiffStagedSchema> {
  name = 'git_diff_staged';
  description = 'Show staged changes.';
  schema = gitDiffStagedSchema;

  async _call(): Promise<string> {
    return runGit(['diff', '--cached']);
  }
}

const gitLogSchema = z.object({
  n: z.number().optional().describe('Maximum number of commits to show, defaults to 10')
});

export class GitLogTool extends CoreTool<typeof gitLogSchema> {
  name = 'git_log';
  description = 'Show recent git commits.';
  schema = gitLogSchema;

  async _call({ n = 10 }: z.infer<typeof gitLogSchema>): Promise<string> {
    const limit = Math.max(1, Math.min(n, 50));
    return runGit(['log', `-${limit}`, '--oneline', '--decorate']);
  }
}

const gitAddSchema = z.object({
  paths: z.string().describe('Paths to add, separated by spaces or commas, or \'.\' for all')
});

export class GitAddTool extends CoreTool<typeof gitAddSchema> {
  name = 'git_add';
  description = 'Stage files for commit. paths can be space or comma separated, or \'.\' ';
  schema = gitAddSchema;

  async _call({ paths }: z.infer<typeof gitAddSchema>): Promise<string> {
    const items = paths
      .replace(/,/g, ' ')
      .split(/\s+/)
      .map(p => p.trim())
      .filter(p => p !== '');

    if (items.length === 0) {
      items.push('.');
    }
    return runGit(['add', ...items]);
  }
}

const gitCommitSchema = z.object({
  message: z.string().describe('Commit message')
});

export class GitCommitTool extends CoreTool<typeof gitCommitSchema> {
  name = 'git_commit';
  description = 'Create a commit with the given message (only staged changes).';
  schema = gitCommitSchema;

  async _call({ message }: z.infer<typeof gitCommitSchema>): Promise<string> {
    if (!message || message.length < 3) {
      return '[ERROR] Commit message too short';
    }
    return runGit(['commit', '-m', message]);
  }
}

const gitPushSchema = z.object({
  remote: z.string().optional().describe('Remote name, defaults to \'origin\''),
  branch: z.string().optional().describe('Branch name to push')
});

export class GitPushTool extends CoreTool<typeof gitPushSchema> {
  name = 'git_push';
  description = 'Push committed changes to a remote repository.';
  schema = gitPushSchema;

  async _call({ remote = 'origin', branch }: z.infer<typeof gitPushSchema>): Promise<string> {
    const args = ['push', remote];
    if (branch) {
      args.push(branch);
    }
    return runGit(args);
  }
}

const gitCheckoutSchema = z.object({
  branch: z.string().describe('Branch name to checkout'),
  create: z.boolean().optional().describe('Whether to create a new branch (-b)')
});

export class GitCheckoutTool extends CoreTool<typeof gitCheckoutSchema> {
  name = 'git_checkout';
  description = 'Switch branches or create a new branch.';
  schema = gitCheckoutSchema;

  async _call({ branch, create = false }: z.infer<typeof gitCheckoutSchema>): Promise<string> {
    const args = ['checkout'];
    if (create) {
      args.push('-b');
    }
    args.push(branch);
    return runGit(args);
  }
}

const gitBranchSchema = z.object({
  name: z.string().optional().describe('If provided, creates a branch with this name'),
  list: z.boolean().optional().describe('Whether to list local branches, defaults to true')
});

export class GitBranchTool extends CoreTool<typeof gitBranchSchema> {
  name = 'git_branch';
  description = 'List local branches or create a new branch.';
  schema = gitBranchSchema;

  async _call({ name, list = true }: z.infer<typeof gitBranchSchema>): Promise<string> {
    if (name) {
      return runGit(['branch', name]);
    }
    return runGit(['branch', '--list']);
  }
}

export const gitStatusTool = new GitStatusTool();
export const gitDiffTool = new GitDiffTool();
export const gitDiffStagedTool = new GitDiffStagedTool();
export const gitLogTool = new GitLogTool();
export const gitAddTool = new GitAddTool();
export const gitCommitTool = new GitCommitTool();
export const gitPushTool = new GitPushTool();
export const gitCheckoutTool = new GitCheckoutTool();
export const gitBranchTool = new GitBranchTool();

export const GIT_TOOLS = [
  gitStatusTool,
  gitDiffTool,
  gitDiffStagedTool,
  gitLogTool,
  gitAddTool,
  gitCommitTool,
  gitPushTool,
  gitCheckoutTool,
  gitBranchTool
];
