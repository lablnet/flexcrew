/**
 * The process-wide fallbacks that code without a tool-call context reads: the tools' default
 * workspace and the parent agent for delegation. A host with several chats points them at the chat
 * it shows; a call that runs inside an `AgentScope` never reads them.
 */
import type { AgentInstance } from '../types/agent_instance.js';
import { configureTools } from '../tools/registry.js';
import { setParentAgentContext } from './parentContext.js';

/**
 * Make `agent` the one the process-wide fallbacks describe.
 *
 * @param agent The agent of the chat that is now the open one
 */
export function useAsFallbackAgent(agent: AgentInstance): void {
  configureTools(agent.workspace);
  setParentAgentContext({ agent, role: agent.role, agentMode: agent.agentMode });
}
