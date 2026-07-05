import { DEFAULT_MAX_TURNS } from '../types/core.js';
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ConfigCommand extends Command {
  name = 'config';
  help = 'Show current configuration or set a key (theme only for now).';
  usage = '[key=value]';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length > 0 && ctx.args[0].includes('=')) {
      const [key, ...rest] = ctx.args[0].split('=');
      const value = rest.join('=');
      if (key === 'theme') {
        ctx.agent.config.theme = value;
        return `[green]Theme set to[/green] ${value}`;
      }
      return `[yellow]Unknown config key:[/yellow] ${key}. Supported: theme=classic|emerald|ocean|sunset`;
    }

    const c = ctx.agent.config;
    return [
      '[bold]Configuration[/bold]\n',
      `• [bold]model:[/bold] ${c.model}`,
      `• [bold]temperature:[/bold] ${c.temperature}`,
      `• [bold]effort:[/bold] ${c.effort || '(default)'}`,
      `• [bold]maxTurns:[/bold] ${c.maxTurns ?? DEFAULT_MAX_TURNS}`,
      `• [bold]maxBudgetUsd:[/bold] ${c.maxBudgetUsd ?? '(none)'}`,
      `• [bold]theme:[/bold] ${c.theme}`,
      `• [bold]session:[/bold] ${ctx.agent.sessionName}`,
      `• [bold]projectRoot:[/bold] ${c.projectRoot}`,
      `• [bold]autoApproveEdits:[/bold] ${c.autoApproveEdits}`,
      `• [bold]autoApproveShell:[/bold] ${c.autoApproveShell}`,
      `• [bold]verbose:[/bold] ${c.verbose ?? false}`,
      `• [bold]allowedTools:[/bold] ${c.allowedTools?.join(', ') || '(all)'}`,
      `• [bold]disallowedTools:[/bold] ${c.disallowedTools?.join(', ') || '(none)'}`,
    ].join('\n');
  }
}
