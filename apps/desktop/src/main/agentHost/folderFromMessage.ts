import { folderFromMessage, type FolderProbe } from '@flexcrew/core/services/workspace/folderFromMessage.js';
import type { DesktopAgentState } from '../../shared/types/agent.js';

export interface FolderFromMessageDeps {
  readState(): DesktopAgentState;
  /** Opens the folder for the open Code chat (the same step as choosing it with the folder button). */
  setCodeWorkspace(folder: string): Promise<unknown>;
  /** A one-line notice in the open chat. */
  notify(text: string): void;
  probe: FolderProbe;
}

/**
 * Before the first message of a Code chat that has no folder: if the user's own message names
 * exactly one existing folder (`folderFromMessage`), use it as the chat's folder, as Claude Code does,
 * instead of asking for access to it in a dialog on the agent's first read. Only for the message the
 * user typed (the host calls this from its send path), only while the chat is idle, has no messages,
 * no worktree and is not on another machine. It never stops the message from being sent.
 */
export function createFolderFromMessage(deps: FolderFromMessageDeps) {
  return async function adoptFolderFromMessage(text: string): Promise<string | null> {
    const state = deps.readState();
    const eligible = state.agentMode === 'build' && !state.codeWorkspaceFolder && !state.remote
      && !state.worktree?.enabled && !state.processing && state.messages.length === 0
      && !text.trimStart().startsWith('/');
    if (!eligible) return null;
    const folder = folderFromMessage(text, deps.probe);
    if (!folder) return null;
    try {
      await deps.setCodeWorkspace(folder);
    } catch {
      // The folder could not be opened (the chat became busy, say): the agent asks as before.
      return null;
    }
    deps.notify(`Working in ${folder}, the folder named in your message. Change it with the folder button.`);
    return folder;
  };
}
