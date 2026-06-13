/**
 * Where a skill was discovered. Order is precedence, lowest first: a later
 * source overrides an earlier skill with the same name.
 */
export type SkillSource = 'builtin' | 'plugin' | 'user' | 'project';

/** Runtime a skill's bundled scripts need inside the VM. */
export type SkillRuntime = 'python' | 'node' | 'none';

export interface SkillMeta {
  name: string;
  path: string;
  description: string;
  /** Discovery tier. Optional for backward compatibility with plugin/legacy callers. */
  source?: SkillSource;
  /** Agent roles for discovery and script execution; instructions remain readable to skill-enabled roles. */
  agents?: string[];
  runtime?: SkillRuntime;
  /** Packages/binaries the VM must provide before scripts run. */
  requires?: string[];
  /** Advisory tools the skill expects. Never grants capabilities beyond the active role policy. */
  allowedTools?: string[];
  /** True when the skill needs VM network access (always needs user approval). */
  network?: boolean;
}

/** Parsed `SKILL.md`. */
export interface SkillDocument {
  name?: string;
  description: string;
  body: string;
  agents: string[];
  runtime: SkillRuntime;
  requires: string[];
  allowedTools: string[];
  network: boolean;
}
