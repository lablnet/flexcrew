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
      '[bold]AgentBuild Status[/bold]',
      `Version: 0.1.0`,
      `Model: ${ctx.agent.modelName}`,
      `Provider: ${auth.provider}`,
      `Session: ${ctx.agent.sessionName}`,
      `Auth: ${keyStatus}`,
      `Context: ${used.toLocaleString()} / ${total.toLocaleString()} (${pct.toFixed(1)}%)`,
      `Budget: ${ctx.agent.budget.summary()}${ctx.agent.config.maxBudgetUsd ? ` / $${ctx.agent.config.maxBudgetUsd} limit` : ''}`,
      `Project: ${ctx.agent.config.projectRoot}`,
    ].join('\n');
  }
}
