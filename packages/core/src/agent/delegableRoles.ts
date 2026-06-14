import type { AgentRole } from '../types/agent.js';

/**
 * Roles that can run as isolated subagents. Finance/DataHub/Design depend on
 * desktop-owned bindings (workspace snapshot, browser, canvas) and are excluded.
 * Kept in a dependency-free module so tool schemas can use it during import.
 */
export const DELEGABLE_ROLES = [
  'coding',
  'cowork',
  'research',
  'review',
  'test-runner',
  'chat',
  'integration',
  'email',
  'calendar',
  'meetings',
  'crm',
] as const satisfies readonly AgentRole[];
export type DelegableRole = (typeof DELEGABLE_ROLES)[number];
