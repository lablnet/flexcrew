import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { createSubagent } from '../agent/factory.js';
import { AgentRole } from '../types/agent.js';
import {
  registerSubagent,
  markSubagentDone,
  markSubagentError,
} from '../services/agent/subagentRegistry.js';

const MAX_PARALLEL = 3;

interface PlanStep {
  task: string;
  role: AgentRole;
}

export class BatchCommand extends Command {
  name = 'batch';
  help = 'Break a large task into parallel subtasks using specialist agents.';
  usage = '<task-description>';

  async execute(ctx: CommandContext): Promise<string | void> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /batch <task-description>[/yellow]';
    }

    const task = ctx.args.join(' ');
    ctx.ui.setProcessing(true, 'Planning batch work units...');

    try {
      const planPrompt = [
        'Break this task into 3-8 independent subtasks for parallel specialist agents.',
        'Return ONLY a JSON array of { "task": string, "role": "coding"|"cowork"|"research"|"review"|"test-runner" }.',
        `Task: ${task}`,
      ].join('\n');

      const raw = await ctx.agent.askSideQuestion(planPrompt);
      let steps: PlanStep[] = [];
      try {
        const match = raw.match(/\[[\s\S]*\]/);
        const parsed = match ? JSON.parse(match[0]) : [];
        steps = parsed.map((s: any) => ({
          task: String(s.task ?? s),
          role: (s.role ?? 'coding') as AgentRole,
        }));
      } catch {
        return `[red]Could not parse subtasks.[/red]\n${raw}`;
      }

      if (steps.length === 0) {
        return '[yellow]No subtasks generated. Try a more specific task.[/yellow]';
      }

      ctx.ui.appendHistory(`[bold]Batch:[/bold] ${steps.length} parallel subtasks (max ${MAX_PARALLEL} at a time)`);

      for (let i = 0; i < steps.length; i += MAX_PARALLEL) {
        const chunk = steps.slice(i, i + MAX_PARALLEL);
        const results = await Promise.all(
          chunk.map(async (step, j) => {
            const subId = `batch-${Date.now()}-${i + j}`;
            registerSubagent(subId, step.role, step.task);
            try {
              const sub = createSubagent(ctx.agent.config, step.role, ctx.agent.workspace);
              await sub.invoke(step.task, undefined, 15);
              const output = sub.getLastAiContent();
              markSubagentDone(subId);
              return { index: i + j + 1, role: step.role, output: output || '(no output)' };
            } catch (e: any) {
              markSubagentError(subId);
              return { index: i + j + 1, role: step.role, output: `[ERROR] ${e.message || e}` };
            }
          })
        );

        for (const r of results) {
          ctx.ui.appendHistory(`\n[bold]Subtask ${r.index} (${r.role}):[/bold]\n${r.output}\n`);
        }
      }

      ctx.agent.saveHistory();
    } catch (e: any) {
      return `[red]Batch failed:[/red] ${e.message || e}`;
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}