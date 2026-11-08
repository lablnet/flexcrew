import type { AgentMode } from '../../types/agent.js';

/** Where a chat lives. `unavailable` = no sync control is shown and nothing leaves the device. */
export type SyncPlace = 'cloud' | 'device' | 'unavailable';

export interface SyncPolicyInput {
  mode: AgentMode;
  signedIn: boolean;
  /** The user's own choice for this chat, if any. */
  choice?: 'cloud' | 'device';
  /** Private-mode chat. */
  isPrivate?: boolean;
  /** Chat that runs on an SSH/WSL machine. */
  isRemote?: boolean;
}

/** Modes whose data (financial, scraped) is not offered for sync in the first version. */
const NEVER_SYNCED_MODES: ReadonlySet<AgentMode> = new Set<AgentMode>(['finance', 'datahub']);

/**
 * The one rule for where a chat lives (docs/chat-sync.md). Plain Chat is cloud by default once signed in; every
 * other mode is device-only until the user turns "Sync with cloud" on for that chat. Used by the host and the
 * renderer so they cannot disagree.
 */
export function syncPolicy(input: SyncPolicyInput): SyncPlace {
  if (!input.signedIn || input.isPrivate || input.isRemote || NEVER_SYNCED_MODES.has(input.mode)) return 'unavailable';
  if (input.choice) return input.choice;
  return input.mode === 'chat' ? 'cloud' : 'device';
}

/** Whether the chat menu / right panel should show the "Sync with cloud" switch. */
export function showsSyncSwitch(input: SyncPolicyInput): boolean {
  return syncPolicy(input) !== 'unavailable';
}
