/**
 * How agents reach the pull requests of their chat. The host that keeps them (desktop) sets the
 * port; without one (CLI, tests) a chat has no pull requests and the tool says so.
 */
import type { ChatPullRequest } from './chatPullRequests.js';
import { chatPullRequestsNote } from './chatPullRequestSummary.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import type { AgentRuntime } from '../../types/agent_runtime.js';
import { isCodeOrCoworkAgent } from '../../agent/agentKind.js';
import type { PullRequestFeedback } from './pullRequestService.js';

export interface ChatPullRequestsPort {
  /** The chat's pull requests, oldest link first. */
  list(sessionName: string): ChatPullRequest[];
  /**
   * Checks, failed logs and review comments of one of the chat's pull requests, read from the
   * host in the chat's own folder (or machine). Refuses an address the chat does not have.
   */
  feedback(sessionName: string, url: string): Promise<PullRequestFeedback>;
}

let port: ChatPullRequestsPort | null = null;

export function setChatPullRequestsPort(next: ChatPullRequestsPort | null): void {
  port = next;
}

export function getChatPullRequestsPort(): ChatPullRequestsPort | null {
  return port;
}

/**
 * The per-turn note listing the chat's pull requests, for a primary Code or Cowork agent (the
 * ones that get `pull_request_feedback`). Empty for any other agent, or without a port.
 */
export function chatPullRequestsNoteFor(agent: Pick<AgentRuntime, 'role' | 'agentMode' | 'sessionName' | 'config' | 'conversationBranch'>): string {
  if (!port || agent.config.isSubagent || !isCodeOrCoworkAgent(agent)) return '';
  try {
    return chatPullRequestsNote(port.list(owningSessionName(agent)));
  } catch {
    // A store that cannot be read must not stop the turn.
    return '';
  }
}
