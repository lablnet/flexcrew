import type { DesktopAgentState } from '../../../shared/types/index.js';

export type WorkspaceTab = 'cowork' | 'code' | 'design';

export function hasWorkspaceForTab(
  state: DesktopAgentState | null | undefined,
  tab: WorkspaceTab,
): boolean {
  if (!state) return false;
  if (tab === 'cowork') return !!state.coworkWorkspaceFolder;
  if (tab === 'code') return !!state.codeWorkspaceFolder;
  return !!state.designWorkspaceFolder;
}

/** Same IPC flow as cowork/code: main-process dialog + set workspace. */
export async function pickAndApplyWorkspace(
  tab: WorkspaceTab,
): Promise<DesktopAgentState | null> {
  switch (tab) {
    case 'cowork':
      return window.agentApi.pickCoworkFolder();
    case 'code':
      return window.agentApi.pickCodeFolder();
    case 'design':
      return window.agentApi.pickDesignFolder();
  }
}

/** Prompt for a folder only when the tab has no workspace yet. */
export async function ensureWorkspaceForTab(
  state: DesktopAgentState | null | undefined,
  tab: WorkspaceTab,
): Promise<DesktopAgentState | null> {
  if (hasWorkspaceForTab(state, tab)) return state ?? null;
  return pickAndApplyWorkspace(tab);
}