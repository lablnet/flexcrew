import type { CommandRegistry } from '@flexcrew/core/commands/base.js';
import type { CommandContext } from '@flexcrew/core/types/commands.js';
import { reloadExtensions } from '@flexcrew/core/services/bootstrap/agentBootstrap.js';
import type { BootstrappedAgent } from '@flexcrew/core/types/bootstrap.js';
import { AIMessage } from '@flexcrew/core';

const MARKUP_TAG = /\[\/?(?:bold|cyan|red|green|yellow|magenta|blue|dim|inverse|primary)\]/g;

function formatCommandOutput(text: string): string {
  return text
    .replace(/\[bold\]([\s\S]*?)\[\/bold\]/g, '**$1**')
    .replace(/\[dim\]([\s\S]*?)\[\/dim\]/g, '*$1*')
    .replace(/\[(?:cyan|primary)\]([\s\S]*?)\[\/(?:cyan|primary)\]/g, '`$1`')
    .replace(/\[(?:green|yellow|red|magenta|blue)\]([\s\S]*?)\[\/(?:green|yellow|red|magenta|blue)\]/g, '**$1**')
    .replace(MARKUP_TAG, '');
}
import type { DesktopCommandUiHooks } from '../shared/types/index.js';

export type { DesktopCommandUiHooks } from '../shared/types/index.js';

export function createDesktopCommandUi(
  boot: BootstrappedAgent,
  registry: CommandRegistry,
  hooks: DesktopCommandUiHooks
) {
  const { appendLiveMessage, msgId, setProcessing, pushState } = hooks;

  const ui = {
    commandRegistry: registry,
    /** The desktop transcript draws chat cards, so commands may return one instead of a text table. */
    supportsCards: true,
    appendHistory(block: string) {
      const content = formatCommandOutput(block.trim());
      if (!content) return;
      const timestamp = new Date().toISOString();
      boot.agent.context.state.messages.push(
        new AIMessage({
          content,
          additional_kwargs: { timestamp },
        })
      );
      appendLiveMessage({
        id: msgId(),
        role: 'assistant',
        content,
        kind: 'text',
        timestamp,
      });
    },
    appendOutput(label: string, content: string) {
      const trimmed = formatCommandOutput(content.trim());
      if (!trimmed) return;
      const timestamp = new Date().toISOString();
      boot.agent.context.state.messages.push(
        new AIMessage({
          content: trimmed,
          additional_kwargs: {
            timestamp,
            flexcrew_output_meta: label,
            flexcrew_kind: 'output',
          },
        })
      );
      appendLiveMessage({
        id: msgId(),
        role: 'assistant',
        content: trimmed,
        meta: label,
        kind: 'output',
        timestamp,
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
        const content = `${text}\n\n---\n*Plan mode:* Reply **approve** to run this plan, or send feedback to revise it.`;
        const timestamp = new Date().toISOString();
        boot.agent.context.state.messages.push(
          new AIMessage({
            content,
            additional_kwargs: { timestamp },
          })
        );
        appendLiveMessage({
          id: msgId(),
          role: 'assistant',
          content,
          kind: 'markdown',
          timestamp,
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