/**
 * Core agent type definitions: roles, modes, execution tiers, and subagent options.
 */

/**
 * Specialist role preset for multi-agent orchestration.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export type AgentRole =
  | 'coding'
  | 'cowork'
  | 'chat'
  | 'design'
  | 'diagram'
  | 'research'
  | 'review'
  | 'test-runner'
  | 'datahub'
  | 'finance'
  | 'integration'
  | 'email'
  | 'calendar'
  | 'meetings'
  | 'crm';

/**
 * Desktop/UI mode: build (coding), chat (read-only), cowork (knowledge work), design, diagram, datahub, or finance.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export type AgentMode = 'build' | 'chat' | 'cowork' | 'design' | 'diagram' | 'datahub' | 'finance';

/**
 * Where shell commands execute: host filesystem, VM, or Docker sandbox.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export type ExecutionTier = 'host' | 'vm' | 'docker';

/**
 * Cowork permission style: ask before acting or act without prompting.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export type PermissionMode = 'ask' | 'act';

/**
 * Options passed when spawning a specialist subagent.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface SubagentSpawnOptions {
  task: string;
  role?: AgentRole;
  files?: string[];
  maxToolCalls?: number;
}
