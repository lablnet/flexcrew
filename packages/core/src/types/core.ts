export type EffortLevel = 'low' | 'medium' | 'high';

export interface ContextUsage {
  used: number;
  total: number;
  remaining: number;
  percent: number;
}

export interface AgentConfig {
  model: string;
  temperature: number;
  maxTokens?: number;
  projectRoot: string;
  contextWindow: number;
  autoApproveEdits: boolean;
  autoApproveShell: boolean;
  respectGitignore: boolean;
  maxFileReadLines: number;
  stream: boolean;
  showTokenUsage: boolean;
  sessionName?: string;
  persistHistory: boolean;
  headless: boolean;
  theme: string;
  mcpConfigPath?: string;
  effort?: EffortLevel;
  maxTurns?: number;
  maxBudgetUsd?: number;
  appendSystemPrompt?: string;
  verbose?: boolean;
  extraDirs?: string[];
  allowedTools?: string[];
  disallowedTools?: string[];
  worktree?: string;
  /** Extra plugin roots (like claude --plugin-dir). Loaded at startup and on /reload-plugins. */
  pluginDirs?: string[];
  /** Auto-compact conversation when context usage crosses the threshold (default: true). */
  autoCompact?: boolean;
  /** Fraction of context window (0–1) that triggers auto-compact (default: 0.85). */
  autoCompactThreshold?: number;
}

export interface AttachedFile {
  path: string;
  content: string;
  tokenEstimate: number;
}

export type ApprovalType = 'shell' | 'file_write' | 'file_edit' | 'file_delete' | 'dir_create' | 'path_move';

export type ApprovalChoice = 'once' | 'always' | 'deny';

export type ApprovalHandler = (
  type: ApprovalType,
  details: string
) => Promise<[boolean, string, boolean]>;