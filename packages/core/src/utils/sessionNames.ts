import type { AgentMode } from '../types/agent.js';
import type { SessionMeta } from '../types/session.js';
import { isCoworkSessionName } from '../types/cowork.js';

export function isChatSessionName(name: string): boolean {
  return name.startsWith('chat-');
}

export function isDesignSessionName(name: string): boolean {
  return name.startsWith('design-');
}

export function isDiagramSessionName(name: string): boolean {
  return name.startsWith('diagram-');
}

/** Identify DataHub chats without matching code, cowork, or design session namespaces. */
export function isDatahubSessionName(name: string): boolean {
  return name.startsWith('datahub-');
}

/** Code / build mode sessions (legacy `session-*` included). */
export function isCodeSessionName(name: string): boolean {
  if (
    isCoworkSessionName(name) ||
    isChatSessionName(name) ||
    isDesignSessionName(name) ||
    isDiagramSessionName(name) ||
    /** Identify DataHub chats without matching code, cowork, or design session namespaces. */
    isDatahubSessionName(name) ||
    isFinanceSessionName(name) ||
    isServerSessionName(name) ||
    name.startsWith('integration-')
  )
    return false;
  return name.startsWith('code-') || name.startsWith('session-');
}

/** Recover the agent mode from a persisted session name, preserving legacy code names. */
export function sessionModeForName(name: string): AgentMode {
  if (isCoworkSessionName(name)) return 'cowork';
  if (isChatSessionName(name)) return 'chat';
  if (isDesignSessionName(name)) return 'design';
  if (isDiagramSessionName(name)) return 'diagram';
  if (isDatahubSessionName(name)) return 'datahub';
  if (isFinanceSessionName(name)) return 'finance';
  if (isServerSessionName(name)) return 'server';
  // Preserve earlier connector conversations without renaming their persisted history.
  if (name.startsWith('integration-')) return 'cowork';
  return 'build';
}

export function isFinanceSessionName(name: string): boolean {
  return name.startsWith('finance-');
}

/** Server chats: one saved remote machine each (`docs/server-agent.md`). */
export function isServerSessionName(name: string): boolean {
  return name.startsWith('server-');
}

export type SessionTab = 'chat' | 'cowork' | 'code' | 'design' | 'diagram' | 'datahub' | 'finance' | 'server';

/** Filter recents by their persisted session namespace rather than the current UI mode. */
export function filterSessionsForTab(tab: SessionTab, sessions: SessionMeta[]): SessionMeta[] {
  return sessions.filter((s) => {
    if (tab === 'chat') return isChatSessionName(s.name);
    if (tab === 'cowork') return isCoworkSessionName(s.name) || s.name.startsWith('integration-');
    if (tab === 'design') return isDesignSessionName(s.name);
    if (tab === 'diagram') return isDiagramSessionName(s.name);
    if (tab === 'finance') return isFinanceSessionName(s.name);
    if (tab === 'datahub') return isDatahubSessionName(s.name);
    if (tab === 'server') return isServerSessionName(s.name);
    return isCodeSessionName(s.name);
  });
}

/** Generate the mode-specific default name used when no explicit chat identity was supplied. */
export function defaultSessionName(mode: AgentMode): string {
  const ts = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
  if (mode === 'chat') return `chat-${ts}`;
  if (mode === 'cowork') return `cowork-${ts}`;
  if (mode === 'design') return `design-${ts}`;
  if (mode === 'diagram') return `diagram-${ts}`;
  if (mode === 'datahub') return `datahub-${ts}`;
  if (mode === 'finance') return `finance-${ts}`;
  if (mode === 'server') return `server-${ts}`;
  return `code-${ts}`;
}

/** Unique session name for an explicit "new task" (never collides within the same minute). */
export function freshSessionName(mode: AgentMode): string {
  const ts = Date.now();
  if (mode === 'chat') return `chat-${ts}`;
  if (mode === 'cowork') return `cowork-${ts}`;
  if (mode === 'design') return `design-${ts}`;
  if (mode === 'diagram') return `diagram-${ts}`;
  if (mode === 'datahub') return `datahub-${ts}`;
  if (mode === 'finance') return `finance-${ts}`;
  if (mode === 'server') return `server-${ts}`;
  return `code-${ts}`;
}

/**
 * The chat a running agent belongs to. An agent answering on a conversation branch still acts for
 * its parent chat, so per-chat resources (browser tabs, desktop control, launched apps) use this name.
 */
export function owningSessionName(agent: { sessionName: string; conversationBranch?: { parentSessionName?: string } }): string {
  return agent.conversationBranch?.parentSessionName ?? agent.sessionName;
}
