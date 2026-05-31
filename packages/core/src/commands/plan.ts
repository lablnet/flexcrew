import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { getPlanningPrompt } from '../prompts/index.js';
import { extractTextContent } from '../utils/messageContent.js';

export class PlanCommand extends Command {
  name = 'plan';
  help = 'Propose a structured plan before writing any code.';
  usage = '<task>';

  async execute(ctx: CommandContext): Promise<string | void> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /plan <task-description>[/yellow]';
    }

    const task = ctx.args.join(' ');
    ctx.ui.setProcessing(true, 'Drafting implementation plan...');

    try {
      const prompt = getPlanningPrompt(task);
      const response = await ctx.agent.llm.invoke([{ role: 'user', content: prompt }]);
      const planText = extractTextContent(response.content);

      ctx.ui.setProcessing(false);

      const setupPlanMode = (text: string) => {
        ctx.ui.setPlanMode(
          text,
          // onApprove
          () => {
            ctx.ui.appendHistory('[green]Plan approved! Proceeding with execution.[/green]');
            // Clear plan mode and start agent execution
            ctx.ui.setPlanMode(null); 
            ctx.ui.setProcessing(true, 'Running approved plan...');
            ctx.agent.invoke(`Plan approved: ${text}. Please execute the steps defined in the plan.`, undefined, 25)
              .then((result: any) => {
                ctx.ui.setProcessing(false);
                const assistant = ctx.agent.getLastAiContent();
                if (assistant) ctx.ui.appendHistory(`\n${assistant}\n`);
                ctx.agent.saveHistory();
              })
              .catch((e: any) => {
                ctx.ui.setProcessing(false);
                ctx.ui.appendHistory(`[red]Execution error:[/red] ${e.message || e}`);
              });
          },
          // onComment
          (comment: string) => {
            ctx.ui.appendHistory(`[yellow]Comment submitted:[/yellow] ${comment}`);
            ctx.ui.setProcessing(true, 'Updating plan with comments...');
            ctx.agent.llm.invoke([
              { role: 'user', content: prompt },
              { role: 'assistant', content: text },
              { role: 'user', content: `Adjust the plan according to this feedback: "${comment}". Output only the updated plan.` }
            ]).then((updatedRes: any) => {
              ctx.ui.setProcessing(false);
              const updatedPlan = extractTextContent(updatedRes.content);
              setupPlanMode(updatedPlan);
            }).catch((e: any) => {
              ctx.ui.setProcessing(false);
              ctx.ui.appendHistory(`[red]Update error:[/red] ${e.message || e}`);
            });
          },
          // onQuit
          () => {
            ctx.ui.appendHistory('[red]Planning aborted.[/red]');
            ctx.ui.setPlanMode(null);
          }
        );
      };

      setupPlanMode(planText);

    } catch (e: any) {
      ctx.ui.setProcessing(false);
      return `[red]Error generating plan:[/red] ${e.message || e}`;
    }
  }
}
