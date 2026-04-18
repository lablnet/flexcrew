import { GitStatusTool } from './gitStatus.js';
import { GitDiffTool } from './gitDiff.js';
import { GitDiffStagedTool } from './gitDiffStaged.js';
import { GitLogTool } from './gitLog.js';
import { GitAddTool } from './gitAdd.js';
import { GitCommitTool } from './gitCommit.js';
import { GitPushTool } from './gitPush.js';
import { GitCheckoutTool } from './gitCheckout.js';
import { GitBranchTool } from './gitBranch.js';
import { GitStashTool } from './gitStash.js';
import { GitStashPopTool } from './gitStashPop.js';
import { GitShowTool } from './gitShow.js';
import { GitBlameTool } from './gitBlame.js';

export const gitStatusTool = new GitStatusTool();
export const gitDiffTool = new GitDiffTool();
export const gitDiffStagedTool = new GitDiffStagedTool();
export const gitLogTool = new GitLogTool();
export const gitAddTool = new GitAddTool();
export const gitCommitTool = new GitCommitTool();
export const gitPushTool = new GitPushTool();
export const gitCheckoutTool = new GitCheckoutTool();
export const gitBranchTool = new GitBranchTool();
export const gitStashTool = new GitStashTool();
export const gitStashPopTool = new GitStashPopTool();
export const gitShowTool = new GitShowTool();
export const gitBlameTool = new GitBlameTool();

export const GIT_TOOLS = [
  gitStatusTool,
  gitDiffTool,
  gitDiffStagedTool,
  gitLogTool,
  gitAddTool,
  gitCommitTool,
  gitPushTool,
  gitCheckoutTool,
  gitBranchTool,
  gitStashTool,
  gitStashPopTool,
  gitShowTool,
  gitBlameTool,
];
