import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { spawnSync } from 'child_process';
import { Workspace } from '../core/workspace.js';

let _workspace: Workspace | null = null;

export function setWorkspace(ws: Workspace): void {
  _workspace = ws;
}

function requireWorkspace(): Workspace {
  if (!_workspace) {
    throw new Error('Workspace not configured');
  }
  return _workspace;
}

function runGit(args: string[], timeout: number = 15000): string {
  const ws = requireWorkspace();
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

export const gitStatusTool = tool(
  async () => {
    return runGit(['status', '--short', '--branch']);
  },
  {
    name: 'git_status',
    description: 'Show `git status` for the current project.',
    schema: z.object({})
  }
);

export const gitDiffTool = tool(
  async ({ path: diffPath = '' }) => {
    const args = ['diff'];
    if (diffPath) {
      args.push(diffPath);
    }
    return runGit(args);
  },
  {
    name: 'git_diff',
    description: 'Show unstaged changes. Optionally for a specific file or directory.',
    schema: z.object({
      path: z.string().optional().describe('Optional relative path of the file/folder to diff')
    })
  }
);

export const gitDiffStagedTool = tool(
  async () => {
    return runGit(['diff', '--cached']);
  },
  {
    name: 'git_diff_staged',
    description: 'Show staged changes.',
    schema: z.object({})
  }
);

export const gitLogTool = tool(
  async ({ n = 10 }) => {
    const limit = Math.max(1, Math.min(n, 50));
    return runGit(['log', `-${limit}`, '--oneline', '--decorate']);
  },
  {
    name: 'git_log',
    description: 'Show recent git commits.',
    schema: z.object({
      n: z.number().optional().describe('Maximum number of commits to show, defaults to 10')
    })
  }
);

export const gitAddTool = tool(
  async ({ paths }) => {
    const items = paths
      .replace(/,/g, ' ')
      .split(/\s+/)
      .map(p => p.trim())
      .filter(p => p !== '');

    if (items.length === 0) {
      items.push('.');
    }
    return runGit(['add', ...items]);
  },
  {
    name: 'git_add',
    description: 'Stage files for commit. paths can be space or comma separated, or \'.\' ',
    schema: z.object({
      paths: z.string().describe('Paths to add, separated by spaces or commas, or \'.\' for all')
    })
  }
);

export const gitCommitTool = tool(
  async ({ message }) => {
    if (!message || message.length < 3) {
      return '[ERROR] Commit message too short';
    }
    return runGit(['commit', '-m', message]);
  },
  {
    name: 'git_commit',
    description: 'Create a commit with the given message (only staged changes).',
    schema: z.object({
      message: z.string().describe('Commit message')
    })
  }
);

export const gitPushTool = tool(
  async ({ remote = 'origin', branch }) => {
    const args = ['push', remote];
    if (branch) {
      args.push(branch);
    }
    return runGit(args);
  },
  {
    name: 'git_push',
    description: 'Push committed changes to a remote repository.',
    schema: z.object({
      remote: z.string().optional().describe('Remote name, defaults to \'origin\''),
      branch: z.string().optional().describe('Branch name to push')
    })
  }
);

export const gitCheckoutTool = tool(
  async ({ branch, create = false }) => {
    const args = ['checkout'];
    if (create) {
      args.push('-b');
    }
    args.push(branch);
    return runGit(args);
  },
  {
    name: 'git_checkout',
    description: 'Switch branches or create a new branch.',
    schema: z.object({
      branch: z.string().describe('Branch name to checkout'),
      create: z.boolean().optional().describe('Whether to create a new branch (-b)')
    })
  }
);

export const gitBranchTool = tool(
  async ({ name, list = true }) => {
    if (name) {
      return runGit(['branch', name]);
    }
    return runGit(['branch', '--list']);
  },
  {
    name: 'git_branch',
    description: 'List local branches or create a new branch.',
    schema: z.object({
      name: z.string().optional().describe('If provided, creates a branch with this name'),
      list: z.boolean().optional().describe('Whether to list local branches, defaults to true')
    })
  }
);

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
