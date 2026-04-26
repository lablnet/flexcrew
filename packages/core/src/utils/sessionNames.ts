import type { AgentMode } from '../types/agent.js';
import type { SessionMeta } from '../types/session.js';
import { isCoworkSessionName } from '../types/cowork.js';

export function isChatSessionName(name: string): boolean {
  return name.startsWith('chat-');
}

export function isDesignSessionName(name: string): boolean {
  return name.startsWith('design-');
}

/** Code / build mode sessions (legacy `session-*` included). */
export function isCodeSessionName(name: string): boolean {
  if (isCoworkSessionName(name) || isChatSessionName(name) || isDesignSessionName(name)) return false;
  return name.startsWith('code-') || name.startsWith('session-');
}

export function sessionModeForName(name: string): AgentMode {
  if (isCoworkSessionName(name)) return 'cowork';
  if (isChatSessionName(name)) return 'chat';
  if (isDesignSessionName(name)) return 'design';
  return 'build';
}

export type SessionTab = 'chat' | 'cowork' | 'code' | 'design';

export function filterSessionsForTab(
  tab: SessionTab,
  sessions: SessionMeta[]
): SessionMeta[] {
  return sessions.filter((s) => {
    if (tab === 'chat') return isChatSessionName(s.name);
    if (tab === 'cowork') return isCoworkSessionName(s.name);
    if (tab === 'design') return isDesignSessionName(s.name);
    return isCodeSessionName(s.name);
  });
}

export function defaultSessionName(mode: AgentMode): string {
  const ts = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
  if (mode === 'chat') return `chat-${ts}`;
  if (mode === 'cowork') return `cowork-${ts}`;
  if (mode === 'design') return `design-${ts}`;
  return `code-${ts}`;
}

/** Unique session name for an explicit "new task" (never collides within the same minute). */
export function freshSessionName(mode: AgentMode): string {
  const ts = Date.now();
  if (mode === 'chat') return `chat-${ts}`;
  if (mode === 'cowork') return `cowork-${ts}`;
  if (mode === 'design') return `design-${ts}`;
  return `code-${ts}`;
}