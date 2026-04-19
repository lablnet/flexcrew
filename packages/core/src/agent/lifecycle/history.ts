import { AgentRuntime } from '../../types/agent_runtime.js';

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
  agent.sessionStore.save(agent.sessionName, agent.context.state.messages);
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
    agent.context.state.messages = messages;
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
  agent.context.state.messages = messages;
  agent.setSessionName(name);
  agent.config.sessionName = name;
  return true;
}
