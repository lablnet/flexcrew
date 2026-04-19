import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class BatchCommand extends Command {
  name = 'batch';
  help = 'Break a large task into parallel subtasks using subagents.';
  usage = '<task-description>';

  async execute(ctx: CommandContext): Promise<string | void> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /batch <task-description>[/yellow]';
    }

    const task = ctx.args.join(' ');
    ctx.ui.setProcessing(true, 'Planning batch work units...');

    try {
      const planPrompt = [
        `Break this task into 3-8 independent subtasks suitable for parallel subagents.`,
        `Return ONLY a JSON array of strings, each a clear subtask prompt.`,
        `Task: ${task}`,
      ].join('\n');

      const raw = await ctx.agent.askSideQuestion(planPrompt);
      let subtasks: string[] = [];
      try {
        const match = raw.match(/\[[\s\S]*\]/);
        subtasks = match ? JSON.parse(match[0]) : [];
      } catch {
        return `[red]Could not parse subtasks.[/red]\n${raw}`;
      }

      if (subtasks.length === 0) {
        return '[yellow]No subtasks generated. Try a more specific task.[/yellow]';
      }

      ctx.ui.appendHistory(`[bold]Batch:[/bold] ${subtasks.length} subtasks`);

      for (let i = 0; i < subtasks.length; i++) {
        ctx.ui.appendHistory(`[dim]Subtask ${i + 1}/${subtasks.length}...[/dim]`);
        await ctx.agent.invoke(
          `Execute batch subtask ${i + 1}: ${subtasks[i]}. Use spawn_subagent if helpful. Report results concisely.`
        );
        const result = ctx.agent.getLastAiContent();
        if (result) ctx.ui.appendHistory(`\n${result}\n`);
      }

      ctx.agent.saveHistory();
    } catch (e: any) {
      return `[red]Batch failed:[/red] ${e.message || e}`;
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}
