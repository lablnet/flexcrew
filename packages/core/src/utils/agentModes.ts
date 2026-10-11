import type { AgentMode } from '../types/agent.js';

const MODES: readonly AgentMode[] = ['build', 'chat', 'cowork', 'design', 'diagram', 'datahub', 'finance', 'server'];

/** Normalize legacy callers before selecting a role; unknown modes must not become Build. */
export function normalizeAgentMode(value: unknown): AgentMode {
  if (value === 'integration') return 'cowork';
  if (typeof value === 'string' && MODES.includes(value as AgentMode)) return value as AgentMode;
  throw new Error('Unsupported agent mode.');
}
