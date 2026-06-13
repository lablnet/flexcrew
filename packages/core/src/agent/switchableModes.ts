import type { AgentMode } from '../types/agent.js';

/**
 * Modes an agent may be switched into at runtime (others need host-side bindings).
 * Dependency-free so tool schemas can read it while modules are still loading.
 */
export const SWITCHABLE_MODES = ['build', 'cowork', 'chat'] as const satisfies readonly AgentMode[];

