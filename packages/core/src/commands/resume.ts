import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ResumeCommand extends Command {
  name = 'resume';
  help = 'List saved sessions or resume one by name.';
  usage = '[session-name]';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length === 0) {
      const sessions = ctx.agent.listSessions();
      if (sessions.length === 0) {
        return '[dim]No saved sessions. Sessions are stored in ~/.agentbuild/projects/<slug>/sessions/[/dim]';
      }
      const lines = ['[bold]Saved Sessions[/bold]'];
      for (const s of sessions) {
        const current = s.name === ctx.agent.sessionName ? ' [cyan](current)[/cyan]' : '';
        lines.push(`  [yellow]${s.name}[/yellow]${current} — ${s.messageCount} msgs, ${s.updatedAt}`);
      }
      lines.push('\n[dim]Usage: /resume <name>[/dim]');
      return lines.join('\n');
    }

    const name = ctx.args[0];
    if (!ctx.agent.loadSession(name)) {
      return `[red]Session not found:[/red] ${name}`;
    }

    ctx.ui.rebuildHistory?.();
    return `[green]Resumed session[/green] [bold]${name}[/bold] (${ctx.agent.context.state.messages.length} messages)`;
  }
}
