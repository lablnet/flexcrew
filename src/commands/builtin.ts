import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { PlanCommand } from './plan.js';
import { SkillifyCommand } from './skillify.js';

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

export class ContextCommand extends Command {
  name = 'context';
  aliases = ['ctx', 'tokens', 'usage'];
  help = 'Show current context window usage, attached files and message count.';

  async execute(ctx: CommandContext): Promise<string> {
    const summary = ctx.agent.getContextSummary();
    const [used, total, pct] = ctx.agent.usage;
    return `[blue]=== Context Window ===[/blue]\n${summary}\n\n[bold]Raw[/bold]: ${used.toLocaleString()} / ${total.toLocaleString()} (${pct.toFixed(1)}%)`;
  }
}

export class FilesCommand extends Command {
  name = 'files';
  aliases = ['ls', 'list', 'tree'];
  help = 'List project files or show tree.';
  usage = '[tree|list] [depth]';

  async execute(ctx: CommandContext): Promise<string | void> {
    const ws = ctx.agent.workspace;
    const args = ctx.args;

    if (args.length > 0 && args[0] === 'tree') {
      const depth = args.length > 1 ? parseInt(args[1], 10) : 2;
      return ws.tree(depth);
    }

    const files = ws.listFiles();
    ctx.ui.appendHistory(`[dim]${files.length} files[/dim]`);
    const shown = files.slice(0, 50);
    for (const f of shown) {
      ctx.ui.appendHistory(f);
    }
    if (files.length > 50) {
      ctx.ui.appendHistory(`... and ${files.length - 50} more`);
    }
  }
}

export class LoadCommand extends Command {
  name = 'load';
  aliases = ['attach', 'read'];
  help = 'Load a file into persistent context.';
  usage = '<file-path>';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /load path/to/file.ext[/yellow]';
    }
    const path = ctx.args[0];
    const content = ctx.agent.workspace.readFile(path);
    if (content.startsWith('[ERROR]')) {
      return content;
    }
    const tokens = ctx.agent.attachFileContent(path, content);
    return `[green]Attached[/green] ${path} (~${tokens} tokens to context)`;
  }
}

export class DetachCommand extends Command {
  name = 'detach';
  help = 'Remove a file from persistent context.';
  usage = '<file-path>';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /detach path/to/file[/yellow]';
    }
    const path = ctx.args[0];
    if (ctx.agent.context.detachFile(path)) {
      return `[green]Detached[/green] ${path}`;
    }
    return 'File was not attached.';
  }
}

export class SummaryCommand extends Command {
  name = 'summary';
  aliases = ['summarize'];
  help = 'Ask the agent to produce a summary of the project or current context.';

  async execute(ctx: CommandContext): Promise<void> {
    const prompt = 'Please provide a concise technical summary of the current project and attached context.';
    ctx.ui.appendHistory('[dim]Asking for summary...[/dim]');
    
    // We execute in background or direct call
    ctx.ui.setProcessing(true, 'Generating project summary...');
    try {
      await ctx.agent.invoke(prompt);
      const assistant = ctx.agent.getLastAiContent();
      if (assistant) {
        ctx.ui.appendHistory(`\n[green]=== Project Summary ===[/green]\n${assistant}\n`);
      }
    } catch (e: any) {
      ctx.ui.appendHistory(`[red]Summary generation failed:[/red] ${e.message || e}`);
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}

export class ClearCommand extends Command {
  name = 'clear';
  aliases = ['reset', 'new'];
  help = 'Clear conversation history and attached context (start fresh).';

  async execute(ctx: CommandContext): Promise<string> {
    ctx.agent.reset();
    ctx.agent.context.clearAttached();
    return '[green]Conversation and context cleared.[/green]';
  }
}

export class ModelCommand extends Command {
  name = 'model';
  help = 'Show current model or switch.';
  usage = '[new-model-string]';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length > 0) {
      const newModel = ctx.args.join(' ');
      return `[yellow]Model switch requested to ${newModel}.[/yellow] Restart the CLI with --model flag to apply.`;
    }
    return `Current model: [bold]${ctx.agent.modelName}[/bold]`;
  }
}

export const BUILTIN_COMMANDS = [
  new HelpCommand(),
  new ContextCommand(),
  new FilesCommand(),
  new LoadCommand(),
  new DetachCommand(),
  new SummaryCommand(),
  new ClearCommand(),
  new ModelCommand(),
  new PlanCommand(),
  new SkillifyCommand(),
];
