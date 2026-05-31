/**
 * Slash command: run a knowledge-work task via a Cowork specialist subagent.
 */
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import {
  registerSubagent,
  markSubagentDone,
  markSubagentError,
  updateSubagentTool,
} from '../services/agent/subagentRegistry.js';
import { toolActivityLabel } from '../utils/toolResult.js';
import { createSubagent } from '../agent/factory.js';

/**
 * `/cowork` command — delegates a one-off Cowork task and streams output to the UI.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class CoworkCommand extends Command {
  name = 'cowork';
  aliases = ['task'];
  help = 'Run a knowledge-work task via a Cowork specialist (documents, files, research).';
  usage = '<task-description>';

  async execute(ctx: CommandContext): Promise<string | void> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /cowork <task>[/yellow]\n[dim]Example: /cowork organize receipts and create expense summary[/dim]';
    }

    const task = ctx.args.join(' ');
    const subId = `cowork-cmd-${Date.now()}`;
    ctx.ui.setProcessing(true, 'Cowork specialist working...');

    try {
      registerSubagent(subId, 'cowork', task);
      const sub = createSubagent(
        { ...ctx.agent.config, agentMode: 'cowork' },
        'cowork',
        ctx.agent.workspace
      );

      sub.onToolStart = (name: unknown, input: unknown) => {
        const action = toolActivityLabel(String(name), input);
        updateSubagentTool(subId, action);
      };

      sub.onToolEnd = () => {
        updateSubagentTool(subId, undefined);
      };

      await sub.invoke(task, undefined, 20);
      const output = sub.getLastAiContent();
      markSubagentDone(subId);
      if (output) ctx.ui.appendHistory(`\n${output}\n`);
      ctx.agent.saveHistory();
    } catch (e: any) {
      markSubagentError(subId);
      return `[red]Cowork failed:[/red] ${e.message || e}`;
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}
