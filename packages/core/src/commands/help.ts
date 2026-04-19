import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class HelpCommand extends Command {
  name = 'help';
  aliases = ['h', '?'];
  help = 'Show available commands and shortcuts.';

  async execute(ctx: CommandContext): Promise<string> {
    const lines: string[] = ['[bold]Available Commands[/bold]'];
    const commands = ctx.ui.commandRegistry.listCommands();
    for (const cmd of commands) {
      const usage = cmd.usage ? ` ${cmd.usage}` : '';
      lines.push(`  [cyan]/${cmd.name}[/cyan]${usage}  — ${cmd.help}`);
    }
    lines.push('\n[bold]Input Shortcuts[/bold]');
    lines.push('  Enter           Send message');
    lines.push('  Option+Enter    Insert newline (multi-line message)');
    lines.push('  Escape+Enter    Insert newline (fallback)');
    lines.push('  Ctrl+C          Cancel / interrupt');
    lines.push('  Ctrl+L          Load/attach a file into context');
    lines.push('  Ctrl+K          Show this help');
    lines.push('  Up/Down         Command history');
    lines.push('\n[bold]Tips[/bold]');
    lines.push('  Mention files with @path/to/file.ext in your message');
    lines.push('  Use /context to see token usage');
    lines.push('  Agent has tools for reading, editing and searching files');
    return lines.join('\n');
  }
}
