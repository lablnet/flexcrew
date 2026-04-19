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
      '[bold]Configuration[/bold]',
      `model: ${c.model}`,
      `temperature: ${c.temperature}`,
      `effort: ${c.effort || '(default)'}`,
      `maxTurns: ${c.maxTurns ?? 25}`,
      `maxBudgetUsd: ${c.maxBudgetUsd ?? '(none)'}`,
      `theme: ${c.theme}`,
      `session: ${ctx.agent.sessionName}`,
      `projectRoot: ${c.projectRoot}`,
      `autoApproveEdits: ${c.autoApproveEdits}`,
      `autoApproveShell: ${c.autoApproveShell}`,
      `verbose: ${c.verbose ?? false}`,
      `allowedTools: ${c.allowedTools?.join(', ') || '(all)'}`,
      `disallowedTools: ${c.disallowedTools?.join(', ') || '(none)'}`,
    ].join('\n');
  }
}
