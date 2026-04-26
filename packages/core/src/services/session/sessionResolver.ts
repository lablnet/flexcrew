import { AgentConfig } from '../../types/core.js';
import { SessionStore } from './sessionStore.js';

export function resolveSessionName(
  config: AgentConfig,
  options: { continueLast?: boolean; resumeName?: string } = {}
): string {
  if (options.resumeName) return options.resumeName;
  if (options.continueLast) {
    const store = new SessionStore(config.projectRoot);
    return store.getLastSessionName() || config.sessionName || 'default';
  }
  return config.sessionName || 'default';
}