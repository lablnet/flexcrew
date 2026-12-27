import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import type { AgentConfig, EffortLevel } from '../types/core.js';
import { EFFORT_LABELS, effectiveEffort, isEffortLevel, supportedEffortLevels } from '../services/llm/effort.js';

/**
 * `/effort [level]`: how much the model thinks before answering (see `services/llm/effort.ts`).
 * Applies to this chat until the app's settings change; the composer's effort menu (desktop) and
 * Settings → Agent & generation set the saved default.
 */
export class EffortCommand extends Command {
  name = 'effort';
  help = 'Show or set how much the model thinks before answering (low, medium, high, xhigh, max).';
  usage = '[level]';

  async execute(ctx: CommandContext): Promise<string> {
    const config = ctx.agent.config as AgentConfig;
    const supported = supportedEffortLevels(config.model);
    const levels = supported.join(', ');

    if (ctx.args.length === 0) {
      if (!supported.length) return `[yellow]${config.model} has no effort setting.[/yellow]`;
      const current = effectiveEffort(config.model, config.effort);
      return `Effort: [bold]${current ? EFFORT_LABELS[current] : 'model default'}[/bold]\nLevels for this model: ${levels}`;
    }

    const requested = ctx.args[0].toLowerCase();
    if (!isEffortLevel(requested)) return `[yellow]Unknown level.[/yellow] Use: low, medium, high, xhigh or max.`;
    if (!supported.length) return `[yellow]${config.model} has no effort setting, so nothing changed.[/yellow]`;

    const level: EffortLevel = requested;
    // The model is rebuilt with the new option; the conversation and its context stay as they are.
    const activate = ctx.agent.prepareModelUpdate({ ...config, effort: level }) as () => void;
    activate();
    const sent = effectiveEffort(config.model, level)!;
    return sent === level
      ? `[green]Effort set to ${EFFORT_LABELS[level]}[/green] for the next reply.`
      : `[green]Effort set to ${EFFORT_LABELS[sent]}[/green] for the next reply (${config.model} has no ${EFFORT_LABELS[level]}).`;
  }
}
