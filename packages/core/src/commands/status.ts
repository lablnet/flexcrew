import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { getAuthStatus } from '../services/auth.js';

export class StatusCommand extends Command {
  name = 'status';
  aliases = ['cost', 'usage', 'stats'];
  help = 'Show version, model, session, budget, and auth status.';

  async execute(ctx: CommandContext): Promise<string> {
    const auth = getAuthStatus(ctx.agent.config.model);
    const keyStatus = Object.keys(auth.keys).length === 0
      ? 'local (no key)'
      : Object.entries(auth.keys).map(([k, v]) => `${k}: ${v ? 'set' : 'missing'}`).join(', ');

    const [used, total, pct] = ctx.agent.usage;

    return [
      '[bold]FlexCrew Status[/bold]\n',
      `• [bold]Version:[/bold] 0.1.0`,
      `• [bold]Model:[/bold] ${ctx.agent.modelName}`,
      `• [bold]Provider:[/bold] ${auth.provider}`,
      `• [bold]Session:[/bold] ${ctx.agent.sessionName}`,
      `• [bold]Auth:[/bold] ${keyStatus}`,
      `• [bold]Context:[/bold] ${used.toLocaleString()} / ${total.toLocaleString()} (${pct.toFixed(1)}%)`,
      `• [bold]Budget:[/bold] ${ctx.agent.budget.summary()}${ctx.agent.config.maxBudgetUsd ? ` / $${ctx.agent.config.maxBudgetUsd} limit` : ''}`,
      `• [bold]Project:[/bold] ${ctx.agent.config.projectRoot}`,
    ].join('\n');
  }
}
