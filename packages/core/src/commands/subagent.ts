import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import {
  resetSubagentStatus,
  setSubagentDone,
  setSubagentError,
  setSubagentRunning,
} from '../services/subagentStatus.js';

export class SubagentCommand extends Command {
  name = 'subagent';
  aliases = ['spawn'];
  help = 'Spawn a child agent for a subtask (same as the spawn_subagent tool).';
  usage = '<task description>';

  async execute(ctx: CommandContext): Promise<string | void> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /subagent <task>[/yellow]\n[dim]Example: /subagent review auth.ts for security issues[/dim]';
    }

    const task = ctx.args.join(' ');
    resetSubagentStatus();
    setSubagentRunning(task);
    ctx.ui.setProcessing(true, 'Subagent running...');

    try {
      await ctx.agent.invoke(
        `Use the spawn_subagent tool to run this subtask and return only the subagent report:\n\n${task}`,
        undefined,
        15
      );
      const output = ctx.agent.getLastAiContent();
      setSubagentDone();
      if (output) {
        ctx.ui.appendHistory('\n' + output + '\n');
      }
      return '[green]Subagent finished.[/green]';
    } catch (e: any) {
      setSubagentError();
      return `[red]Subagent failed:[/red] ${e.message || e}`;
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}
