import type { AgentMode, AgentRole, ExecutionTier, PermissionMode } from './agent.js';

/** How much effort a model puts into an answer; see services/llm/effort.ts for what each provider gets. */
export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type ContextWindowSource = 'provider' | 'model-default' | 'fallback' | 'override';

export interface ContextUsage {
  used: number;
  total: number;
  remaining: number;
  percent: number;
  contextWindowSource?: ContextWindowSource;
}

export interface AgentConfig {
  model: string;
  temperature: number;
  maxTokens?: number;
  projectRoot: string;
  contextWindow: number;
  contextWindowSource?: ContextWindowSource;
  autoApproveEdits: boolean;
  autoApproveShell: boolean;
  respectGitignore: boolean;
  maxFileReadLines: number;
  stream: boolean;
  showTokenUsage: boolean;
  sessionName?: string;
  persistHistory: boolean;
  /**
   * An incognito chat (see `services/session/incognito.ts`): nothing of it is saved (`persistHistory` is
   * false), it has no memory, and it cannot pass its words to another chat. Set only by the host.
   */
  incognito?: boolean;
  /** Research is on for this chat: each turn gets research instructions (`services/research/researchMode.ts`). Set by the host. */
  research?: boolean;
  headless: boolean;
  theme: string;
  mcpConfigPath?: string;
  effort?: EffortLevel;
  /** Model/tool rounds allowed per user message. Defaults to DEFAULT_MAX_TURNS. */
  maxTurns?: number;
  maxBudgetUsd?: number;
  appendSystemPrompt?: string;
  verbose?: boolean;
  extraDirs?: string[];
  allowedTools?: string[];
  disallowedTools?: string[];
  /**
   * A further limit on top of every other rule: of the tools the agent would have, only these
   * (a custom specialist's `tools`). Absent means no further limit; an empty list means no tools.
   * Unlike `allowedTools`, a role's policy never replaces it.
   */
  onlyTools?: string[];
  worktree?: string;
  /** Extra plugin roots (like claude --plugin-dir). Loaded at startup and on /reload-plugins. */
  pluginDirs?: string[];
  /** "Worktree branch prefix" setting, for worktrees a specialist is given. */
  worktreeBranchPrefix?: string;
  /** The agent keeps notes between chats of a project (default on); off removes its memory tools and the list of notes. */
  agentMemory?: boolean;
  /** Auto-compact conversation when context usage crosses the threshold (default: true). */
  autoCompact?: boolean;
  /** Show the model many connector and plugin tools by name only and let it load them (default on). */
  toolsOnDemand?: boolean;
  /** Fraction of context window (0–1) that triggers auto-compact (default: 0.85). */
  autoCompactThreshold?: number;
  /** Agent role preset (coding, cowork, research, review, test-runner). */
  role?: AgentRole;
  /** Desktop/UI mode: build = coding, chat = read-only, cowork = knowledge work. */
  agentMode?: AgentMode;
  /** True when instantiated as a spawned specialist (isolated session). */
  isSubagent?: boolean;
  /** Extra folders the cowork agent may access beyond projectRoot. */
  connectedDirs?: string[];
  /** Ask before acting vs act without asking (Cowork-style). */
  permissionMode?: PermissionMode;
  /** Model that checks commands in Auto mode (`provider:model`); empty or absent uses the chat's model. */
  safetyCheckModel?: string;
  /** `provider:model` for the find-and-read specialists (explore, research); empty means the chat's own model. */
  exploreModel?: string;
  /** Every model the host lets a specialist run with (`provider:model`). Absent where the host keeps no such list (the CLI). */
  offeredModels?: string[];
  /** The chat works in a folder on another machine: files and shell commands go there (`projectRoot` stays a local folder for the chat's own data). */
  remote?: { connection: import('../services/remote/connection.js').RemoteConnection; folder: string };
  /** Override execution tier for shell commands. */
  executionTier?: ExecutionTier;
  /** Enable LLM task router before invoke (supervisor). */
  supervisorEnabled?: boolean;
  /** Active Cowork project id (desktop). */
  coworkProjectId?: string;
  /** Desktop: fixed root for session history (decoupled from workspace folder). */
  sessionStoreRoot?: string;
  /** Active storage provider instance (decoupled persistence backend). */
  storageProvider?: any;
  /** Desktop Computer Use feature toggle and runtime policy options. */
  desktopControlEnabled?: boolean;
  desktopControlFocusMode?: 'auto' | 'background' | 'foreground';
  desktopControlAllowAnyApp?: boolean;
  desktopControlAdapter?: 'auto' | 'unified' | 'native';
}

export interface AttachedFile {
  path: string;
  content: string;
  tokenEstimate: number;
}

export type ApprovalType =
  | 'shell'
  | 'file_write'
  | 'file_edit'
  | 'file_delete'
  | 'dir_create'
  | 'path_move'
  | 'agent_handoff'
  | 'skill_network'
  | 'integration_action'
  | 'filesystem_access'
  | 'desktop_control'
  | 'app_control'
  | 'web_browser'
  | 'start_session'
  | 'server_change';

export type ApprovalChoice = 'once' | 'always' | 'deny';

export type ApprovalHandler = (
  type: ApprovalType,
  details: string
) => Promise<[boolean, string, boolean]>;

/** Default model/tool rounds per user message (large tasks such as building an app need many). */
export const DEFAULT_MAX_TURNS = 1000;
