import type { PermissionMode } from '../../types/agent.js';
import { ACCEPT_EDITS_MODE_NOTE, AUTO_MODE_NOTE, PLAN_MODE_NOTE } from '../../prompts/tools/orchestration/presentPlan.js';

/**
 * Changing a chat's permission mode from inside core (an approved plan ends Plan mode). The host
 * owns the mode it shows and persists, so it listens here instead of core reaching into a host.
 */
export interface PermissionModeChange {
  sessionName: string;
  mode: PermissionMode;
}

type ModeAgent = { sessionName: string; config: { permissionMode?: PermissionMode } };

const listeners = new Set<(change: PermissionModeChange) => void>();

export function onPermissionModeChange(listener: (change: PermissionModeChange) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Set the agent's mode and tell hosts. */
export function changePermissionMode(agent: ModeAgent, mode: PermissionMode): void {
  agent.config.permissionMode = mode;
  for (const listener of listeners) {
    try {
      listener({ sessionName: agent.sessionName, mode });
    } catch {
      // A host that fails to update its view must not undo the mode change.
    }
  }
}

/** What the agent is told at the start of a turn about the mode it is in ('' for Ask and Act). */
export function permissionModePromptNote(mode: PermissionMode | undefined): string {
  if (mode === 'plan') return PLAN_MODE_NOTE;
  if (mode === 'accept-edits') return ACCEPT_EDITS_MODE_NOTE;
  if (mode === 'auto') return AUTO_MODE_NOTE;
  return '';
}
