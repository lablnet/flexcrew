/**
 * Which tool calls of a chat count as opening a pull request, and the links they printed. Pure.
 * Invariant: a link counts only when it points at the chat's own repository.
 */
import type { GitRemote } from './gitHost.js';
import { isSameRepository, pullRequestRefsIn, type PullRequestRef } from './pullRequestUrls.js';

const SHELL_TOOLS = new Set(['run_shell', 'start_background_task']);
/** Commands that open a pull request, or push to a branch whose pull request the host then names. */
const CREATES_PULL_REQUEST = /(^|[\s;&|(])(gh\s+pr\s+create|glab\s+mr\s+create|tea\s+(pr|prs|pulls?)\s+create|az\s+repos\s+pr\s+create|hub\s+pull-request|git\s+push)\b/;
/** A connector tool that opens a pull request (`create_pull_request`, `createMergeRequest`, …). */
const CREATING_TOOL = /(create|open)[_-]?(pull[_-]?request|merge[_-]?request)|(pull[_-]?request|merge[_-]?request)[_-]?(create|open)/i;

function commandOf(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input && typeof input === 'object') {
    const value = (input as { command?: unknown; cmd?: unknown }).command ?? (input as { cmd?: unknown }).cmd;
    if (typeof value === 'string') return value;
  }
  return '';
}

/**
 * Pull requests a tool call of the chat opened: links in the output of a shell command that
 * creates a pull request (or pushes, when the host answers with the branch's pull request), or of
 * a connector tool that creates one. Only links to the chat's own repository count.
 */
export function pullRequestsCreatedBy(call: { toolName: string; input: unknown; output: string }, remote: Pick<GitRemote, 'host' | 'owner' | 'repo'>): PullRequestRef[] {
  // A connector tool is named `mcp__<server>__<tool>`; its own name is the last part.
  const name = call.toolName.split('__').pop() ?? call.toolName;
  const creates = SHELL_TOOLS.has(call.toolName) ? CREATES_PULL_REQUEST.test(commandOf(call.input)) : CREATING_TOOL.test(name);
  if (!creates) return [];
  return pullRequestRefsIn(call.output).filter(ref => isSameRepository(ref, remote));
}
