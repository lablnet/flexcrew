import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { createSubagent } from '../agent/factory.js';
import { AgentRole } from '../types/agent.js';
import {
  registerSubagent,
  markSubagentDone,
  markSubagentError,
  clearFinishedSubagents,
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

      ctx.ui.appendHistory(`[bold]Batch:[/bold] ${steps.length} parallel subtasks planned:\n` + steps.map((s, idx) => `• [bold]Subtask ${idx + 1} (${s.role}):[/bold] ${s.task}`).join('\n'));

      for (let i = 0; i < steps.length; i += MAX_PARALLEL) {
        const chunk = steps.slice(i, i + MAX_PARALLEL);
        ctx.ui.setProcessing(true, `Running batch subtasks ${i + 1}-${Math.min(i + MAX_PARALLEL, steps.length)} of ${steps.length}...`);
        await Promise.all(
          chunk.map(async (step, j) => {
            const index = i + j + 1;
            const subId = `batch-${Date.now()}-${i + j}`;
            registerSubagent(subId, step.role, step.task);
            ctx.ui.rebuildHistory?.();
            try {
              const sub = createSubagent(ctx.agent.config, step.role, ctx.agent.workspace);
              await sub.invoke(step.task, undefined, 15);
              const output = sub.getLastAiContent();
              markSubagentDone(subId);
              ctx.ui.rebuildHistory?.();
              const label = `✓ Subtask ${index} (${step.role}): ${step.task}`;
              if (typeof ctx.ui.appendOutput === 'function') {
                ctx.ui.appendOutput(label, output || '(no output)');
              } else {
                ctx.ui.appendHistory(`\n<details><summary>[bold]✓ Subtask ${index} (${step.role}):[/bold] ${step.task}</summary>\n\n${output || '(no output)'}\n</details>\n`);
              }
            } catch (e: any) {
              markSubagentError(subId);
              ctx.ui.rebuildHistory?.();
              const label = `✗ Subtask ${index} (${step.role}) [Failed]: ${step.task}`;
              const errContent = `[ERROR] ${e.message || e}`;
              if (typeof ctx.ui.appendOutput === 'function') {
                ctx.ui.appendOutput(label, errContent);
              } else {
                ctx.ui.appendHistory(`\n[red]✗ Subtask ${index} (${step.role}) failed:[/red] ${e.message || e}\n`);
              }
            }
          })
        );
      }

      clearFinishedSubagents();
      ctx.ui.rebuildHistory?.();
      ctx.agent.saveHistory();
    } catch (e: any) {
      return `[red]Batch failed:[/red] ${e.message || e}`;
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}