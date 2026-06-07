/**
 * Slash command: list or create locally stored cron-scheduled agent tasks.
 */
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { getStorageProvider } from '../services/storage/factory.js';

/**
 * `/schedule` command — manages scheduled tasks persisted under the project store.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class ScheduleCommand extends Command {
  name = 'schedule';
  help = 'List or create scheduled Cowork/Build tasks (stored locally; manual run for now).';
  usage = '[list|add <name> <cron> <prompt>]';

  async execute(ctx: CommandContext): Promise<string | void> {
    const root = ctx.agent.config.projectRoot;
    const provider = ctx.agent.storageProvider ?? getStorageProvider(root);

    if (ctx.args.length === 0 || ctx.args[0] === 'list') {
      const raw = await provider.schedules.listSchedules(root);
      const tasks = Array.isArray(raw) ? raw : [];
      if (tasks.length === 0) return '[dim]No scheduled tasks. Use /schedule add <name> <cron> <prompt>[/dim]';
      return tasks
        .map((t) => `- ${t.name} (${t.cron}) [${t.agentMode}] ${t.enabled ? 'on' : 'off'}: ${t.prompt.slice(0, 60)}`)
        .join('\n');
    }

    if (ctx.args[0] === 'add' && ctx.args.length >= 4) {
      const [, name, cron, ...rest] = ctx.args;
      const prompt = rest.join(' ');
      await provider.schedules.saveSchedule(
        {
          id: `sched-${Date.now()}`,
          name,
          cron,
          prompt,
          frequency: 'custom',
          agentMode: ctx.agent.agentMode ?? 'build',
          enabled: true,
          createdAt: new Date().toISOString(),
        },
        root,
      );
      return `[green]Scheduled task "${name}" saved.[/green] Automatic execution requires desktop app running.`;
    }

    return '[yellow]Usage: /schedule list | /schedule add <name> <cron> <prompt>[/yellow]';
  }
}