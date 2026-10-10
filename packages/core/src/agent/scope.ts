/**
 * Per-session agent state. Several agents can be alive in one process (parallel chats on the
 * desktop, concurrent users on the server); everything that used to be a module-level "current"
 * value lives here instead, carried by `AsyncLocalStorage` for the duration of a turn.
 *
 * Every accessor (`requestApproval`, `currentToolSignal`, `getSessionTodos`, `CoreTool.workspace`,
 * `getQAHandler`, the bridges) reads the scope first. The module-level values remain only as the
 * fallback for hosts that run one agent per process (the CLI), so nothing changes for them.
 *
 * A field left `undefined` means "this scope does not decide": the accessor falls back. `null`
 * means "explicitly none" (for example no approval handler: nothing can be approved by a person).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { ApprovalHandler } from '../types/core.js';
import type { QAResolvers } from '../types/qa.js';
import type { TaskTodo } from '../types/taskTodo.js';
import type { DesktopBridge, VmBridge } from '../types/bridge.js';
import type { DesktopControlBridge } from '../types/desktopControl.js';
import type { Workspace } from '../workspace/Workspace.js';
import type { LimiterWait, ProviderLimiter } from '../services/llm/providerLimiter.js';

export interface AgentScopeBridges {
  vm?: VmBridge | null;
  desktop?: DesktopBridge | null;
  desktopControl?: DesktopControlBridge | null;
}

export interface AgentScope {
  /** The chat this scope belongs to. */
  readonly sessionName: string;
  /** Asks the user to approve an action in this chat. */
  approvalHandler?: ApprovalHandler | null;
  /** Project root whose `permissions.json` applies when a request has no agent context. */
  approvalProjectRoot?: string | null;
  /** Shows multiple-choice questions (and plans) for this chat. */
  qaHandler?: QAResolvers | null;
  /** Controller of the turn that is running in this chat, if any. */
  runController: AbortController | null;
  /** This chat's task list. */
  todos: TaskTodo[];
  /** Workspace tools use when a call has no agent context of its own. */
  workspace?: Workspace;
  bridges: AgentScopeBridges;
  /** Shared by every chat of the host, so agents on one API key queue and back off together. */
  providerLimiter?: ProviderLimiter;
  /** Told when this chat starts (and, with null, stops) waiting for the provider. */
  onProviderWait?: (wait: LimiterWait | null) => void;
  /** Awaited before every model call; a budget gate holds the chat here when a limit is reached. */
  beforeModelCall?: (signal?: AbortSignal) => Promise<void>;
  /** Told what each model call used, so limits can act between calls of one long turn. */
  onModelUsage?: (usage: ModelCallUsage) => void;
  /** What this chat has used in total: every model call made for it, its helpers' included. */
  sessionUsage?: () => { tokens: number; usd: number };
}

export interface ModelCallUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Estimated cost of this call in US dollars. */
  usd: number;
}

export type AgentScopeInit = Pick<AgentScope, 'sessionName'> & Partial<Omit<AgentScope, 'sessionName' | 'runController' | 'todos'>>;

const storage = new AsyncLocalStorage<AgentScope>();

export function createAgentScope(init: AgentScopeInit): AgentScope {
  return { ...init, bridges: { ...init.bridges }, runController: null, todos: [] };
}

/** Run `operation` (and everything it awaits) inside `scope`. */
export function withAgentScope<T>(scope: AgentScope, operation: () => T): T {
  return storage.run(scope, operation);
}

/**
 * Run `operation` outside any scope. For work a tool starts on behalf of ANOTHER chat (a nested chat's
 * first turn): what it awaits must not see the calling chat's approvals, stop signal or bridges.
 */
export function withoutAgentScope<T>(operation: () => T): T {
  return storage.exit(operation);
}

/** The scope of the turn this code is running in, or undefined outside any scope (the CLI). */
export function currentAgentScope(): AgentScope | undefined {
  return storage.getStore();
}

/** Start a turn in `scope`: any earlier turn of the same chat is stopped first. */
export function beginScopeRun(scope: AgentScope): AbortSignal {
  scope.runController?.abort();
  scope.runController = new AbortController();
  return scope.runController.signal;
}

/** Stop the turn running in `scope`. Other scopes are not touched. */
export function abortScopeRun(scope: AgentScope): void {
  scope.runController?.abort();
}

export function endScopeRun(scope: AgentScope): void {
  scope.runController = null;
}
