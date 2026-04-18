import * as fs from 'fs';
import * as path from 'path';
import { BaseMessage } from '@langchain/core/messages';
import { deserializeMessages } from '../../services/messageSerializer.js';
import { AgentRuntime } from '../types.js';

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

  // Load session history
  let messages = agent.sessionStore.load(agent.sessionName);
  // If no session history, try to migrate legacy history
  if (!messages) {
    messages = migrateLegacyHistory(agent);
  }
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

/**
 * Migrate legacy history.
 *
 * @param agent Agent runtime state
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Array of messages
 */
function migrateLegacyHistory(agent: AgentRuntime): BaseMessage[] | null {
  // Check if legacy history exists
  const legacyPath = path.join(agent.config.projectRoot, '.agentbuild', 'chat_history.json');
  if (!fs.existsSync(legacyPath)) return null;

  try {
    // Read legacy history
    const raw = fs.readFileSync(legacyPath, { encoding: 'utf-8' });
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const messages = deserializeMessages(parsed);
    agent.sessionStore.save(agent.sessionName, messages);
    return messages;
  } catch {
    return null;
  }
}
