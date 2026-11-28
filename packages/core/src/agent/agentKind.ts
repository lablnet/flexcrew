/**
 * Which kind of agent this is. One definition, so tool gating (`graph/builder.ts`) and per-turn
 * notes (`services/git/chatPullRequestsPort.ts`) cannot drift apart.
 */
import type { AgentRuntime } from '../types/agent_runtime.js';

/**
 * Whether the agent works in Code (Build) or Cowork, by role or by mode. Tools that drive apps on
 * the user's computer and the chat's pull request tool are offered only to these agents.
 */
export function isCodeOrCoworkAgent(agent: Pick<AgentRuntime, 'role' | 'agentMode'>): boolean {
  return agent.role === 'coding' || agent.role === 'cowork' || agent.agentMode === 'build' || agent.agentMode === 'cowork';
}
