import { HumanMessage } from '@langchain/core/messages';
import { AgentRuntime } from '../../types/agent_runtime.js';
import type { MessageAttachment } from '../../types/attachment.js';
import { sanitizeMessageHistory } from '../../services/session/sanitizeMessageHistory.js';

/**
 * Save history.
 *
 * @param agent Agent runtime state
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function saveHistory(agent: AgentRuntime): void {
  if (!agent.config.persistHistory) return;
  const messages = sanitizeMessageHistory(agent.context.state.messages);
  agent.sessionStore.save(agent.sessionName, messages);
}

/**
 * Append the user's message and persist immediately (before the agent runs).
 * Ensures conversation history survives crashes, interrupts, and errors.
 */
export function persistUserTurn(
  agent: AgentRuntime,
  userInput: string,
  attachments?: MessageAttachment[]
): void {
  if (!agent.config.persistHistory) return;

  const userMessage = attachments?.length
    ? new HumanMessage({ content: userInput, additional_kwargs: { attachments } })
    : new HumanMessage(userInput);

  agent.context.state.messages.push(userMessage);
  saveHistory(agent);
}

/**
 * Load history.
 *
 * @param agent Agent runtime state
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function loadHistory(agent: AgentRuntime): void {
  if (!agent.config.persistHistory) return;

  const messages = agent.sessionStore.load(agent.sessionName);
  if (messages) {
    agent.context.state.messages = sanitizeMessageHistory(messages);
  }
}

/**
 * List sessions.
 *
 * @param agent Agent runtime state
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Array of sessions
 */
export function listSessions(agent: AgentRuntime) {
  return agent.sessionStore.list();
}

/**
 * Load session.
 *
 * @param agent Agent runtime state
 * @param name Session name
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Boolean indicating success
 */
export function loadSession(agent: AgentRuntime, name: string): boolean {
  const messages = agent.sessionStore.load(name);
  if (!messages) return false;
  agent.context.state.messages = sanitizeMessageHistory(messages);
  agent.setSessionName(name);
  agent.config.sessionName = name;
  return true;
}
