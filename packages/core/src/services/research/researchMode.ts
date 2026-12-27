/**
 * Research mode: while it is on for a chat (`AgentConfig.research`, set by the host per chat), every
 * turn of the chat's own Code, Cowork or Chat agent gets research instructions for that turn only
 * (`researchModeNote`), the way Claude's Research toggle works. Nothing else changes: the same tools
 * and approvals apply. Pure, so the renderer can use `canResearch` too.
 */
import type { AgentMode } from '../../types/agent.js';
import { researchModeNote } from '../../prompts/research/researchMode.js';

/** Kinds of chat Research is offered in. */
export const RESEARCH_MODES: ReadonlySet<AgentMode> = new Set<AgentMode>(['chat', 'build', 'cowork']);

export function canResearch(mode: AgentMode | undefined): boolean {
  return !!mode && RESEARCH_MODES.has(mode);
}

/** The part of an agent this rule reads. */
export interface ResearchAgent {
  agentMode?: string;
  config: { research?: boolean; isSubagent?: boolean };
}

/**
 * The research instructions for this turn, or '' when Research is off, for a subagent (a research
 * specialist already has its own brief), or for a chat that has no web search tool.
 */
export function researchNoteFor(agent: ResearchAgent, toolNames: ReadonlySet<string>): string {
  if (!agent.config.research || agent.config.isSubagent || !canResearch(agent.agentMode as AgentMode)) return '';
  if (!toolNames.has('web_search')) return '';
  return researchModeNote({ delegate: toolNames.has('spawn_subagent'), canAsk: toolNames.has('ask_multiple_choice') });
}
