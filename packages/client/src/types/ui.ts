import { CommandRegistry } from '@agentbuild/core/commands/base.js';

export interface ConsoleUiApi {
  appendHistory: (block: string) => void;
  commandRegistry: CommandRegistry;
  setProcessing: (proc: boolean, status?: string) => void;
  rebuildHistory?: () => void;
  reloadPlugins?: () => Promise<string>;
  reloadMcp?: () => Promise<string>;
  reloadExtensions?: () => Promise<string>;
  setPlanMode: (
    text: string | null,
    onApprove?: () => void,
    onComment?: (comment: string) => void,
    onQuit?: () => void
  ) => void;
  collapseOldDiffBlocks?: () => void;
}