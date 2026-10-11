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
  | 'explore'
  | 'review'
  | 'test-runner'
  | 'datahub'
  | 'finance'
  | 'integration'
  | 'email'
  | 'calendar'
  | 'meetings'
  | 'crm'
  | 'server';

/**
 * Desktop/UI mode: build (coding), chat (read-only), cowork (knowledge work), design, diagram, datahub, finance,
 * or server (one saved remote machine, see `docs/server-agent.md`).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export type AgentMode = 'build' | 'chat' | 'cowork' | 'design' | 'diagram' | 'datahub' | 'finance' | 'server';

/**
 * Where shell commands execute: host filesystem, VM, Docker sandbox, or a remote machine (SSH or WSL).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export type ExecutionTier = 'host' | 'vm' | 'docker' | 'ssh';

/**
 * How much the agent may do without asking. The rules for each mode live in
 * `services/agent/approvalPolicy.ts` (`permissionModeDecision`), nowhere else.
 * - `ask`: ask before each action.
 * - `accept-edits`: file edits are approved automatically; commands and everything else still ask.
 * - `plan`: read and plan only; file changes and commands are blocked until a plan is approved.
 * - `auto`: file edits are approved automatically and each command is checked by rules and a
 *   safety-check model (`autoClassifier.ts`); anything unclear still asks.
 * - `act`: act without asking, except for sensitive and high-impact actions.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export type PermissionMode = 'ask' | 'accept-edits' | 'plan' | 'auto' | 'act';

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
