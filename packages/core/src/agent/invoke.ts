import { permissionModePromptNote } from '../services/agent/permissionMode.js';
import { owningSessionName } from '../utils/sessionNames.js';
import { listHandoffPackages } from '../services/design/designRoutes.js';
import { previewPromptNote } from '../services/preview/autoVerify.js';
import { devServersOf } from '../services/preview/runtime.js';
import { randomUUID } from 'node:crypto';
import { skillDisclosureGuard } from '../services/skills/SkillProtection.js';
import { executeGraphTurn } from './lifecycle/executeGraph.js';
import { isRunAborted } from '../services/agent/interrupt.js';
import { estimateTokens } from '../utils/tokens.js';
import { extractTextContent } from '../utils/messageContent.js';
import { normalizeToolResult } from '../utils/toolResult.js';
import { AgentRuntime } from '../types/agent_runtime.js';
import { maybeAutoCompact } from './lifecycle/compact.js';
import { classifyTaskRole } from './graph/supervisorRouter.js';
import { getAgentTools } from './graph/builder.js';
import { researchNoteFor } from '../services/research/researchMode.js';
import { createSubagent } from './factory.js';
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import { saveHistory, persistUserTurn } from './lifecycle/history.js';
import { sanitizeMessageHistory } from '../services/session/sanitizeMessageHistory.js';
import type { MessageAttachment } from '../types/attachment.js';
import { getAgentSkillRegistry } from '../services/skills/agentSkills.js';
import { getSkillAccess } from '../services/skills/SkillAccess.js';
import { rankSkills } from '../services/skills/SkillRanking.js';
import { buildSkillCatalogPrompt } from '../services/skills/SkillCatalogPrompt.js';
import { withPrivateSkillContext } from '../services/skills/SkillPrivateContext.js';
import { withTurnContext, withTurnSkillPrompt } from './prompt/turn.js';
import { isIntegrationConfig } from '../services/connectors/agentPolicy.js';
import { memoryIndexNote } from '../services/memory/agentMemory.js';
import { chatPullRequestsNoteFor } from '../services/git/chatPullRequestsPort.js';
import { chatMemoryOf, hasAgentMemory } from '../services/memory/chatMemoryAccess.js';
import { canStartSubagents, loadSpecialistDefinitions, specialistCatalogNote, specialistFolders } from '../services/specialists/specialistDefinitions.js';

/**
 * Invoke the agent with the given input.
 *
 * @param agent Agent runtime state
 * @param userInput Input to the agent
 * @param attachedContext Optional attached context
 * @param maxToolCalls Optional maximum number of tool calls
 * @param runConfig Optional run configuration
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Invocation result
 */
export interface InvokeOptions {
  attachments?: MessageAttachment[];
  /** Id to give the user message this turn adds (used when re-sending an edited message). */
  messageId?: string;
}

export async function invokeAgent(
  agent: AgentRuntime,
  userInput: string,
  attachedContext?: string,
  maxToolCalls?: number,
  runConfig?: any,
  invokeOptions?: InvokeOptions
): Promise<any> {
  // Options may come directly or via runConfig; either source can supply each field (as before).
  const runOptions = runConfig?.invokeOptions as InvokeOptions | undefined;
  const messageId = invokeOptions?.messageId ?? runOptions?.messageId;

  // Check if budget is over limit
  if (agent.config.maxBudgetUsd && agent.budget.isOverBudget(agent.config.maxBudgetUsd)) {
    throw new Error(`Budget limit reached: ${agent.budget.summary()}`);
  }

  // Check if run is aborted
  const signal = runConfig?.signal as AbortSignal | undefined;
  if (isRunAborted(signal)) {
    throw new Error('Interrupted');
  }

  // Auto-compact when context usage crosses the configured threshold
  const autoCompactResult = await maybeAutoCompact(agent);
  if (autoCompactResult) {
    agent.lastAutoCompact = autoCompactResult;
  }

  if (
    agent.config.supervisorEnabled &&
    !agent.config.isSubagent &&
    !isIntegrationConfig(agent.config)
  ) {
    const targetRole = await classifyTaskRole(agent, userInput);
    if (targetRole !== agent.role) {
      agent.onSupervisorDelegate?.({ fromRole: agent.role, toRole: targetRole });
      const sub = createSubagent(agent.config, targetRole, agent.workspace);
      sub.onToolStart = agent.onToolStart;
      sub.onToolEnd = agent.onToolEnd;
      await sub.invoke(userInput, attachedContext, maxToolCalls, runConfig);
      const report = sub.getLastAiContent();
      agent.context.state.messages.push(new HumanMessage({ content: userInput, id: messageId || randomUUID() }));
      agent.context.state.messages.push(
        new AIMessage(`[Supervisor delegated to ${targetRole}]\n\n${report}`)
      );
      saveHistory(agent);
      return { messages: agent.context.state.messages };
    }
  }

  // Build messages
  const messages: any[] = [];
  let skillPrompt = '';
  // Surface relevant entries even when the startup catalog exceeded its budget.
  // Dedicated Finance/DataHub modes remain outside the general skill system.
  if (
    agent.role !== 'finance' &&
    agent.role !== 'datahub' &&
    getSkillAccess({ name: '', path: '', description: '' }, agent.role, agent.config).canLoad
  ) {
    const skills = getAgentSkillRegistry(agent).listForRole(agent.role);
    const relevant = buildSkillCatalogPrompt(
      rankSkills(skills, agent.role, userInput).slice(0, 6),
      1800
    );
    if (relevant) skillPrompt = `Task-relevant skill suggestions:\n${relevant}`;
  }
  let contextBlock = agent.context.getContextForPrompt();
  // The mode can change between turns, so it is stated per turn instead of in the system prompt.
  const modeNote = permissionModePromptNote(agent.config.permissionMode);
  if (modeNote) contextBlock = (contextBlock + '\n\n' + modeNote).trim();
  // A running preview with auto-verify on: remind the agent to check the page after edits.
  const previewNote = agent.config.isSubagent ? '' : previewPromptNote(devServersOf(owningSessionName(agent)), !agent.config.remote && listHandoffPackages(agent.workspace?.root ?? agent.config.projectRoot ?? '').length > 0);
  if (previewNote) contextBlock = (contextBlock + '\n\n' + previewNote).trim();
  // Custom specialists are files the user can edit at any time, so they are listed per turn.
  const specialistNote = canStartSubagents(agent) ? specialistCatalogNote(loadSpecialistDefinitions(specialistFolders(agent.config.remote ? undefined : (agent.workspace?.root ?? agent.config.projectRoot)))) : '';
  if (specialistNote) contextBlock = (contextBlock + '\n\n' + specialistNote).trim();
  // What the agent saved in earlier chats of this project: the list only, a note's text is read on demand.
  const memoryNote = hasAgentMemory(agent) ? memoryIndexNote(chatMemoryOf(agent).list()) : '';
  if (memoryNote) contextBlock = (contextBlock + '\n\n' + memoryNote).trim();
  // The pull requests this chat opened or works on, so a later "check the review" finds them (desktop keeps them).
  const pullRequestNote = chatPullRequestsNoteFor(agent);
  if (pullRequestNote) contextBlock = (contextBlock + '\n\n' + pullRequestNote).trim();
  // Research on for this chat: this turn is answered as a research task (the user turns it on and off).
  const researchNote = agent.config.research ? researchNoteFor(agent, new Set(getAgentTools(agent).map(tool => tool.name))) : '';
  if (researchNote) contextBlock = (contextBlock + '\n\n' + researchNote).trim();
  if (attachedContext) {
    // Append attached context to context block
    contextBlock = (contextBlock + '\n\n' + attachedContext).trim();
  }


  const attachments = invokeOptions?.attachments ?? runOptions?.attachments;

  // Repair any incomplete tool_use/tool_result pairs from prior interrupted turns.
  agent.context.state.messages = sanitizeMessageHistory(agent.context.state.messages);

  // Rebuild cumulative excerpt evidence after a process restart, without persisting private sources.
  const disclosure = skillDisclosureGuard(agent, agent.sessionName);
  for (const message of agent.context.state.messages) {
    if (message.getType() === 'ai') disclosure.check(extractTextContent(message.content));
  }

  // Persist the user message immediately so history survives failures mid-turn.
  persistUserTurn(agent, userInput, attachments, messageId);

  // Add conversation history (includes the new user message).
  messages.push(...agent.context.state.messages);

  const result = await withPrivateSkillContext(agent, agent.sessionName, () =>
    withTurnSkillPrompt(skillPrompt, () =>
      // The context is for this turn's requests only; it is never part of the graph's input (see `withTurnContext`).
      withTurnContext(contextBlock, () => executeGraphTurn(agent, messages, maxToolCalls, runConfig))
    )
  );

  const newMessages = result.messages || [];
  agent.context.state.messages = sanitizeMessageHistory(newMessages);
  saveHistory(agent);

  // Estimate tokens usage for this run
  const inputEst = estimateTokens(userInput, agent.config.model);
  const outputEst = estimateTokens(getLastAiContent(agent), agent.config.model);
  agent.budget.addEstimate(inputEst, outputEst, agent.config.model);

  return result;
}

/**
 * Get last AI content.
 *
 * @param agent Agent runtime state
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Last AI content
 */
export function getLastAiContent(agent: AgentRuntime): string {
  const messages = agent.context.state.messages;
  // Loop backwards to find the last AI content
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.getType() === 'ai') {
      return extractTextContent(m.content);
    }
  }
  return '';
}

/**
 * Get recent tool activity.
 *
 * @param agent Agent runtime state
 * @param limit Number of recent tool activities to get
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Array of recent tool activities
 */
export function getRecentToolActivity(agent: AgentRuntime, limit: number = 5): string[] {
  // Initialize output array
  const out: string[] = [];
  // Get last 10 messages
  const messages = agent.context.state.messages;
  const start = Math.max(0, messages.length - 10);
  // Loop backwards to find the last tool activity
  for (let i = start; i < messages.length; i++) {
    const m = messages[i];
    if (m.getType() === 'tool') {
      const name = (m as any).name || 'tool';
      let content = normalizeToolResult(m.content);
      if (content.length > 2000) {
        content = content.slice(0, 2000) + '\n... [truncated]';
      }
      out.push(`${name}: ${content}`);
    }
  }
  return out.slice(-limit);
}
