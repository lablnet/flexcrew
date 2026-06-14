import * as path from 'path';

import type { AgentRuntime } from '../../types/agent_runtime.js';
import type { SkillMeta } from '../../types/skill.js';
import { createSkillRegistry, SkillRegistry } from './SkillRegistry.js';

/** Minimal agent shape needed to resolve skills; keeps callers free of the full runtime. */
export type SkillAgentContext = Pick<AgentRuntime, 'config'> & { pluginSkills?: SkillMeta[] };

/**
 * Registry for an agent: built-in < its plugin skills < user < project.
 *
 * @param agent Agent (or any object exposing `config.projectRoot` and optional `pluginSkills`)
 */
export function getAgentSkillRegistry(agent: SkillAgentContext): SkillRegistry {
  return createSkillRegistry(agent.config.projectRoot, agent.pluginSkills ?? []);
}

/** Registry for tool calls that run without a parent agent (tests, headless use). */
export function getRegistryForRoot(projectRoot: string): SkillRegistry {
  return createSkillRegistry(path.resolve(projectRoot));
}

