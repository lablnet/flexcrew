/**
 * Which agents have a memory, and which one. Kept in one place so the tools, the per-turn list and
 * the tool gating in the graph builder cannot disagree.
 */
import { ChatMemory } from './agentMemory.js';

/** The part of an agent these rules read. */
export interface MemoryAgent {
  role?: string;
  agentMode?: string;
  config: { isSubagent?: boolean; agentMemory?: boolean; projectRoot?: string; incognito?: boolean };
}

/** Chat mode has no project: it talks about anything, from the app's own folder. */
function isPlainChat(agent: MemoryAgent): boolean {
  return agent.role === 'chat' || agent.agentMode === 'chat';
}

function worksInProject(agent: MemoryAgent): boolean {
  return agent.role === 'coding' || agent.role === 'cowork' || agent.agentMode === 'build' || agent.agentMode === 'cowork';
}

/**
 * Whether an agent keeps notes between chats: a chat's own Code, Cowork or Chat agent, while the
 * user has left memory on. Never a subagent, an incognito chat (it neither reads nor writes notes), or the
 * Finance, DataHub, Design or Diagram agents.
 */
export function hasAgentMemory(agent: MemoryAgent): boolean {
  if (agent.config.isSubagent || agent.config.incognito || agent.config.agentMemory === false) return false;
  return isPlainChat(agent) || worksInProject(agent);
}

/**
 * The memory of an agent's chat: the user's notes, plus the project's for a chat that works in a
 * project. A plain Chat has only the user's.
 */
export function chatMemoryOf(agent: MemoryAgent): ChatMemory {
  return new ChatMemory(worksInProject(agent) && !isPlainChat(agent) && agent.config.projectRoot ? agent.config.projectRoot : null);
}
