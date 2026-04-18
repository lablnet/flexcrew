import type { CommandRegistry } from '@agentbuild/core/commands/base.js';
import type { CommandContext } from '@agentbuild/core/types/commands.js';
import { reloadExtensions } from '@agentbuild/core/services/bootstrap/agentBootstrap.js';
import type { BootstrappedAgent } from '@agentbuild/core/services/bootstrap/agentBootstrap.js';

const MARKUP_TAG = /\[\/?(?:bold|cyan|red|green|yellow|magenta|blue|dim|inverse|primary)\]/g;

function stripMarkup(text: string): string {
  return text.replace(MARKUP_TAG, '');
}
import type { ChatMessage } from '../shared/types.js';

export interface DesktopCommandUiHooks {
  appendLiveMessage: (message: ChatMessage) => void;
  msgId: () => string;
  setProcessing: (processing: boolean, status?: string) => void;
  pushState: () => void;
}

export function createDesktopCommandUi(
  boot: BootstrappedAgent,
  registry: CommandRegistry,
  hooks: DesktopCommandUiHooks
) {
  const { appendLiveMessage, msgId, setProcessing, pushState } = hooks;

  const ui = {
    commandRegistry: registry,
    appendHistory(block: string) {
      const content = stripMarkup(block.trim());
      if (!content) return;
      appendLiveMessage({
        id: msgId(),
        role: 'assistant',
        content,
        kind: 'text',
        timestamp: new Date().toISOString(),
      });
    },
    setProcessing(proc: boolean, status?: string) {
      setProcessing(proc, status);
    },
    rebuildHistory() {
      pushState();
    },
    collapseOldDiffBlocks() {
      // Desktop collapses diffs in the message list; no-op for commands.
    },
    setPlanMode(
      text: string | null,
      onApprove?: () => void,
      _onComment?: (comment: string) => void,
      _onQuit?: () => void
    ) {
      if (text) {
        appendLiveMessage({
          id: msgId(),
          role: 'assistant',
          content: `${text}\n\n---\n*Plan mode:* Reply **approve** to run this plan, or send feedback to revise it.`,
          kind: 'markdown',
          timestamp: new Date().toISOString(),
        });
        if (onApprove) {
          // Store for simple approve-via-chat could be future work; plan is visible in chat.
          void onApprove;
        }
      }
    },
    reloadExtensions: () => reloadExtensions(boot.agent, boot.pluginHost, boot.mcpHost),
    reloadMcp: async () => boot.mcpHost.reload(boot.agent),
    reloadPlugins: async () => boot.pluginHost.reload(boot.agent),
  };

  return ui;
}

export function buildCommandContext(
  boot: BootstrappedAgent,
  registry: CommandRegistry,
  hooks: DesktopCommandUiHooks,
  rawInput: string
): CommandContext {
  const ui = createDesktopCommandUi(boot, registry, hooks);
  return {
    agent: boot.agent,
    ui,
    args: [],
    rawInput,
    reloadExtensions: ui.reloadExtensions,
    reloadMcp: ui.reloadMcp,
    reloadPlugins: ui.reloadPlugins,
  };
}